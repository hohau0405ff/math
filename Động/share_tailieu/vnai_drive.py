# -*- coding: utf-8 -*-
"""
Module tích hợp lưu trữ đám mây drive.vn-ai.cloud (HCDrive REST API)
Dành cho hệ thống EduShare:
- API Name: api_edu_share
- Thư mục lưu trữ: edushare
- Phương thức xác thực: Bearer Token (API Key dạng 9d_live_...)
- Hỗ trợ HTTP Client non-blocking (httpx.AsyncClient) cho FastAPI async/BackgroundTasks
  và httpx.Client đồng bộ cho worker nền.
- Hỗ trợ tải trực tiếp thông qua backend proxy/stream (không mở giao diện bên thứ 3)
- Hỗ trợ tự động xóa file định kỳ
"""

import os
import re
import json
import uuid
import time
import asyncio
import weakref
from typing import Optional, Dict, Any, Tuple, List

import httpx

# ==================== CẤU HÌNH API DRIVE ====================
def get_env_var(name: str, default: str = "") -> str:
    val = os.environ.get(name, "").strip()
    if val:
        return val
    try:
        if os.path.exists(".env"):
            with open(".env", "r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if line.startswith(f"{name}="):
                        return line.split("=", 1)[1].strip().strip('"').strip("'")
    except Exception:
        pass
    return default


VNAI_DRIVE_BASE_URL = get_env_var("VNAI_DRIVE_BASE_URL", "https://drive.vn-ai.cloud/api").rstrip("/")
VNAI_DRIVE_API_NAME = get_env_var("VNAI_DRIVE_API_NAME", "api_edu_share")
VNAI_DRIVE_API_KEY = get_env_var("VNAI_DRIVE_API_KEY", "9d_live_cvdiyshE_-XUasvP99t7s0fQSEaTwjIpmrCAnJ9GtPg")
VNAI_DRIVE_FOLDER = get_env_var("VNAI_DRIVE_FOLDER", "edushare")
VNAI_DRIVE_FOLDER_ID = get_env_var("VNAI_DRIVE_FOLDER_ID", "")

# Cache endpoint upload đã kiểm tra thành công
_CACHED_UPLOAD_URL: Optional[str] = None
_CACHED_FOLDER_ID: Optional[str] = VNAI_DRIVE_FOLDER_ID or None
_ASYNC_UPLOAD_SEMS: "weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, asyncio.Semaphore]" = weakref.WeakKeyDictionary()


def _get_async_upload_sem() -> asyncio.Semaphore:
    loop = asyncio.get_running_loop()
    sem = _ASYNC_UPLOAD_SEMS.get(loop)
    if sem is None:
        sem = asyncio.Semaphore(1)
        _ASYNC_UPLOAD_SEMS[loop] = sem
    return sem


def get_auth_headers() -> Dict[str, str]:
    """Tạo headers chứa API Key xác thực Bearer Token"""
    api_key = get_env_var("VNAI_DRIVE_API_KEY", VNAI_DRIVE_API_KEY)
    return {
        "Authorization": f"Bearer {api_key}",
        "User-Agent": f"EduShare-Client/{VNAI_DRIVE_API_NAME}"
    }


def _build_multipart_payload(
    files_meta_json: str,
    file_field_name: str,
    filename: str,
    mime_type: str,
    file_bytes: bytes
) -> Tuple[bytes, str]:
    """
    Xây dựng chuẩn payload multipart/form-data theo tài liệu HCDrive API:
    Phần 'filesMeta' (JSON) PHẢI đứng trước các phần tệp 'file-0'.
    Header Content-Disposition chỉ chứa safe ASCII filename để tương thích tối đa với Fastify/busboy.
    Tên tệp đầy đủ (kể cả có dấu tiếng Việt, khoảng trắng) được định danh trong filesMeta.
    """
    boundary = f"----WebKitFormBoundary{uuid.uuid4().hex}"
    crlf = b"\r\n"
    parts = []

    # 1. Phần filesMeta (JSON string, định dạng chuẩn form field giống curl)
    parts.append(f"--{boundary}".encode("utf-8"))
    parts.append(b'Content-Disposition: form-data; name="filesMeta"')
    parts.append(b"Content-Type: application/json; charset=utf-8")
    parts.append(b"")
    parts.append(files_meta_json.encode("utf-8"))

    # 2. Phần tệp nhị phân (file-0)
    ext = os.path.splitext(filename)[1]
    base = os.path.splitext(filename)[0]
    safe_base = re.sub(r'[^a-zA-Z0-9_-]', '_', base)
    if not safe_base:
        safe_base = "file"
    safe_part_filename = f"{safe_base}{ext}"

    parts.append(f"--{boundary}".encode("utf-8"))
    parts.append(f'Content-Disposition: form-data; name="{file_field_name}"; filename="{safe_part_filename}"'.encode("utf-8"))
    parts.append(f"Content-Type: {mime_type or 'application/octet-stream'}".encode("utf-8"))
    parts.append(b"")
    parts.append(file_bytes)

    # 3. Kết thúc boundary
    parts.append(f"--{boundary}--".encode("utf-8"))
    parts.append(b"")

    body = crlf.join(parts)
    content_type = f"multipart/form-data; boundary={boundary}"
    return body, content_type


def _prepare_upload_request(
    file_bytes: bytes,
    filename: str,
    mime_type: str,
    target_folder_id: Optional[str]
) -> Tuple[List[str], Dict[str, str], bytes]:
    """Chuẩn bị URL ứng viên, headers và payload RFC 7578 cho upload HCDrive."""
    base_url = get_env_var("VNAI_DRIVE_BASE_URL", VNAI_DRIVE_BASE_URL)
    field_name = "file-0"
    file_meta_item: Dict[str, Any] = {
        "fieldName": field_name,
        "fileName": filename,
        "mimeType": mime_type or "application/octet-stream",
        "sizeBytes": str(len(file_bytes))
    }
    if target_folder_id:
        file_meta_item["folderId"] = target_folder_id

    files_meta_json = json.dumps([file_meta_item])
    body, content_type = _build_multipart_payload(
        files_meta_json=files_meta_json,
        file_field_name=field_name,
        filename=filename,
        mime_type=mime_type,
        file_bytes=file_bytes
    )

    headers = get_auth_headers()
    headers["Content-Type"] = content_type
    headers["Content-Length"] = str(len(body))

    candidate_urls: List[str] = []
    if _CACHED_UPLOAD_URL:
        candidate_urls.append(_CACHED_UPLOAD_URL)
    clean_base = base_url.rstrip("/")
    if clean_base.endswith("/api"):
        endpoint_v1 = f"{clean_base}/v1/uploads"
    else:
        endpoint_v1 = f"{clean_base}/api/v1/uploads"
    candidate_urls.extend([
        endpoint_v1,
        "https://drive.vn-ai.cloud/api/v1/uploads"
    ])
    seen = set()
    candidate_urls = [u for u in candidate_urls if not (u in seen or seen.add(u))]
    return candidate_urls, headers, body


def _parse_upload_success(
    upload_url: str,
    data: Dict[str, Any],
    filename: str,
    mime_type: str,
    file_size_len: int
) -> Optional[Dict[str, Any]]:
    """Phân tích JSON phản hồi từ HCDrive sau khi upload thành công."""
    global _CACHED_UPLOAD_URL
    files_res = data.get("files", [])
    if files_res and len(files_res) > 0:
        file_info = files_res[0]
        _CACHED_UPLOAD_URL = upload_url
        file_id = file_info.get("id")
        provider_file_id = file_info.get("providerFileId")
        print(f"[VNAI Drive Success]: Đã upload '{filename}' lên edushare -> ID: {file_id}, ProviderID: {provider_file_id}")
        return {
            "status": "success",
            "file_id": file_id,
            "provider_file_id": provider_file_id,
            "name": file_info.get("name", filename),
            "size_bytes": file_info.get("sizeBytes", file_size_len),
            "mime_type": file_info.get("mimeType", mime_type),
            "folder_id": file_info.get("folderId"),
            "created_at": file_info.get("createdAt"),
            "raw_info": file_info
        }
    return None


def _match_folder_id_from_list(data: Any, folder_name: str) -> Optional[str]:
    folders = data.get("folders", []) if isinstance(data, dict) else []
    for f in folders:
        if f.get("name") == folder_name:
            return f.get("id")
    return None


def _build_download_candidates(file_id: str, provider_file_id: Optional[str]) -> Tuple[List[str], List[str]]:
    base_url = get_env_var("VNAI_DRIVE_BASE_URL", VNAI_DRIVE_BASE_URL)
    api_urls = [
        f"{base_url}/files/{file_id}/download",
        f"https://drive.vn-ai.cloud/api/files/{file_id}/download"
    ]
    seen = set()
    api_urls = [u for u in api_urls if not (u in seen or seen.add(u))]

    cdn_urls: List[str] = []
    if provider_file_id:
        cdn_urls = [
            f"https://drive.google.com/uc?export=download&id={provider_file_id}",
            f"https://lh3.googleusercontent.com/d/{provider_file_id}"
        ]
    return api_urls, cdn_urls


def _is_valid_cdn_payload(content: bytes, mime: str = "") -> bool:
    if not content:
        return False
    mime_lower = (mime or "").lower()
    head_lower = content[:500].lstrip().lower()
    if "text/html" in mime_lower:
        return False
    if head_lower.startswith(b"<!doctype html") or head_lower.startswith(b"<html") or (b"<html" in head_lower and (b"google" in head_lower or b"accounts" in head_lower)):
        return False
    return True


# ==================== PHIÊN BẢN ASYNC NON-BLOCKING (HTTPX ASYNCCLIENT) ====================

async def get_or_create_edushare_folder_async() -> Optional[str]:
    """Tra cứu hoặc tạo thư mục 'edushare' trên drive.vn-ai.cloud bất đồng bộ qua httpx."""
    global _CACHED_FOLDER_ID
    if _CACHED_FOLDER_ID:
        return _CACHED_FOLDER_ID

    folder_name = get_env_var("VNAI_DRIVE_FOLDER", "edushare")
    base_url = get_env_var("VNAI_DRIVE_BASE_URL", VNAI_DRIVE_BASE_URL)
    headers = get_auth_headers()

    async with httpx.AsyncClient(timeout=httpx.Timeout(8.0, connect=5.0)) as client:
        try:
            resp = await client.get(f"{base_url}/folders", headers=headers)
            if resp.status_code == 200:
                fid = _match_folder_id_from_list(resp.json(), folder_name)
                if fid:
                    _CACHED_FOLDER_ID = fid
                    print(f"[VNAI Drive]: Đã tìm thấy thư mục '{folder_name}' (ID: {_CACHED_FOLDER_ID})")
                    return _CACHED_FOLDER_ID
        except Exception:
            pass

        try:
            req_headers = dict(headers)
            req_headers["Content-Type"] = "application/json"
            resp = await client.post(
                f"{base_url}/folders",
                json={"name": folder_name, "parentId": None},
                headers=req_headers
            )
            if resp.status_code in (200, 201):
                data = resp.json()
                folder_id = data.get("id") or (data.get("folder") or {}).get("id")
                if folder_id:
                    _CACHED_FOLDER_ID = folder_id
                    print(f"[VNAI Drive]: Đã tạo mới thư mục '{folder_name}' (ID: {_CACHED_FOLDER_ID})")
                    return _CACHED_FOLDER_ID
        except Exception:
            pass

    return _CACHED_FOLDER_ID


async def upload_to_vnai_drive_async(
    file_bytes: bytes,
    filename: str,
    mime_type: str = "application/pdf",
    folder_id: Optional[str] = None
) -> Optional[Dict[str, Any]]:
    """Tải file nhị phân lên drive.vn-ai.cloud (HCDrive) bất đồng bộ bằng httpx.AsyncClient."""
    api_key = get_env_var("VNAI_DRIVE_API_KEY", VNAI_DRIVE_API_KEY)
    if not api_key:
        print("[VNAI Drive Warn]: Chưa cấu hình VNAI_DRIVE_API_KEY")
        return None

    async with _get_async_upload_sem():
        target_folder_id = folder_id or await get_or_create_edushare_folder_async()
        candidate_urls, headers, body = _prepare_upload_request(
            file_bytes=file_bytes,
            filename=filename,
            mime_type=mime_type,
            target_folder_id=target_folder_id
        )

        last_error = None
        timeout = httpx.Timeout(60.0, connect=10.0)
        backoff_delays = [1.5, 3.0, 5.0]
        async with httpx.AsyncClient(timeout=timeout) as client:
            for upload_url in candidate_urls:
                for attempt in range(4):
                    try:
                        if attempt > 0:
                            _, headers, body = _prepare_upload_request(
                                file_bytes=file_bytes,
                                filename=filename,
                                mime_type=mime_type,
                                target_folder_id=target_folder_id
                            )
                        resp = await client.post(upload_url, content=body, headers=headers)
                        if 200 <= resp.status_code < 300:
                            parsed = _parse_upload_success(upload_url, resp.json(), filename, mime_type, len(file_bytes))
                            if parsed:
                                return parsed
                        else:
                            last_error = f"HTTP {resp.status_code}: {resp.text[:300]}"
                            if resp.status_code in (404, 405):
                                break
                            if resp.status_code in (400, 429, 500, 502, 503, 504) and attempt < 3:
                                await asyncio.sleep(backoff_delays[attempt])
                                continue
                            print(f"[VNAI Drive Error] {upload_url} -> {last_error}")
                            break
                    except Exception as ex:
                        last_error = str(ex)
                        if attempt < 3:
                            await asyncio.sleep(backoff_delays[attempt])
                            continue
                        break

        print(f"[VNAI Drive Upload Failed]: {last_error}")
        return None


async def upload_file_path_to_vnai_drive_async(
    file_path: str,
    filename: str,
    mime_type: str = "application/pdf",
    folder_id: Optional[str] = None
) -> Optional[Dict[str, Any]]:
    """Đọc tệp từ đĩa trong worker thread và upload bất đồng bộ lên HCDrive."""
    def _read_bytes() -> bytes:
        with open(file_path, "rb") as f_in:
            return f_in.read()

    file_bytes = await asyncio.to_thread(_read_bytes)
    if not file_bytes:
        return None
    return await upload_to_vnai_drive_async(
        file_bytes=file_bytes,
        filename=filename,
        mime_type=mime_type,
        folder_id=folder_id
    )


async def fetch_file_binary_async(file_id: str, provider_file_id: Optional[str] = None) -> Optional[Tuple[bytes, str]]:
    """Tải trực tiếp nội dung nhị phân từ HCDrive hoặc CDN bất đồng bộ qua httpx.AsyncClient."""
    headers = get_auth_headers()
    api_urls, cdn_urls = _build_download_candidates(file_id, provider_file_id)
    timeout = httpx.Timeout(30.0, connect=10.0)

    async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
        for dl_url in api_urls:
            try:
                resp = await client.get(dl_url, headers=headers)
                if resp.status_code == 200 and resp.content:
                    mime = resp.headers.get("Content-Type", "application/octet-stream")
                    return resp.content, mime
            except Exception:
                pass

        for cdn_url in cdn_urls:
            try:
                resp = await client.get(cdn_url, headers={"User-Agent": "Mozilla/5.0"})
                mime = resp.headers.get("Content-Type", "application/octet-stream")
                if resp.status_code == 200 and _is_valid_cdn_payload(resp.content, mime):
                    return resp.content, mime
            except Exception:
                pass

    return None


async def delete_from_vnai_drive_async(file_id: str, provider_file_id: Optional[str] = None) -> bool:
    """Xóa tệp khỏi drive.vn-ai.cloud bất đồng bộ qua httpx.AsyncClient."""
    if not file_id:
        return False

    base_url = get_env_var("VNAI_DRIVE_BASE_URL", VNAI_DRIVE_BASE_URL)
    headers = get_auth_headers()
    del_urls = [
        f"{base_url}/files/{file_id}",
        f"https://drive.vn-ai.cloud/api/files/{file_id}"
    ]
    deleted = False

    async with httpx.AsyncClient(timeout=httpx.Timeout(12.0, connect=5.0)) as client:
        for u in del_urls:
            try:
                resp = await client.delete(u, headers=headers)
                if resp.status_code in (200, 204):
                    print(f"[VNAI Drive Delete]: Đã xóa file ID {file_id} trên drive.vn-ai.cloud")
                    deleted = True
                    break
            except Exception:
                pass

        try:
            perm_url = f"{base_url}/files/batch/permanent"
            h = dict(headers)
            h["Content-Type"] = "application/json"
            await client.request("DELETE", perm_url, json={"fileIds": [file_id]}, headers=h)
        except Exception:
            pass

    return deleted


# ==================== PHIÊN BẢN ĐỒNG BỘ (HTTPX CLIENT) CHO WORKER NỀN ====================

def get_or_create_edushare_folder() -> Optional[str]:
    """
    Tra cứu hoặc tạo thư mục 'edushare' trên drive.vn-ai.cloud nếu API Key hỗ trợ.
    Nếu API Key chỉ có scope files:upload, sẽ trả về VNAI_DRIVE_FOLDER_ID nếu có.
    """
    global _CACHED_FOLDER_ID
    if _CACHED_FOLDER_ID:
        return _CACHED_FOLDER_ID

    folder_name = get_env_var("VNAI_DRIVE_FOLDER", "edushare")
    base_url = get_env_var("VNAI_DRIVE_BASE_URL", VNAI_DRIVE_BASE_URL)
    headers = get_auth_headers()

    with httpx.Client(timeout=httpx.Timeout(8.0, connect=5.0)) as client:
        try:
            resp = client.get(f"{base_url}/folders", headers=headers)
            if resp.status_code == 200:
                fid = _match_folder_id_from_list(resp.json(), folder_name)
                if fid:
                    _CACHED_FOLDER_ID = fid
                    print(f"[VNAI Drive]: Đã tìm thấy thư mục '{folder_name}' (ID: {_CACHED_FOLDER_ID})")
                    return _CACHED_FOLDER_ID
        except Exception:
            pass

        try:
            req_headers = dict(headers)
            req_headers["Content-Type"] = "application/json"
            resp = client.post(
                f"{base_url}/folders",
                json={"name": folder_name, "parentId": None},
                headers=req_headers
            )
            if resp.status_code in (200, 201):
                data = resp.json()
                folder_id = data.get("id") or (data.get("folder") or {}).get("id")
                if folder_id:
                    _CACHED_FOLDER_ID = folder_id
                    print(f"[VNAI Drive]: Đã tạo mới thư mục '{folder_name}' (ID: {_CACHED_FOLDER_ID})")
                    return _CACHED_FOLDER_ID
        except Exception:
            pass

    return _CACHED_FOLDER_ID


def upload_to_vnai_drive(
    file_bytes: bytes,
    filename: str,
    mime_type: str = "application/pdf",
    folder_id: Optional[str] = None
) -> Optional[Dict[str, Any]]:
    """
    Tải file nhị phân lên drive.vn-ai.cloud (HCDrive) vào thư mục edushare.
    Trả về dict chứa thông tin file: id, providerFileId, name, sizeBytes, v.v.
    """
    api_key = get_env_var("VNAI_DRIVE_API_KEY", VNAI_DRIVE_API_KEY)
    if not api_key:
        print("[VNAI Drive Warn]: Chưa cấu hình VNAI_DRIVE_API_KEY")
        return None

    target_folder_id = folder_id or get_or_create_edushare_folder()
    candidate_urls, headers, body = _prepare_upload_request(
        file_bytes=file_bytes,
        filename=filename,
        mime_type=mime_type,
        target_folder_id=target_folder_id
    )

    last_error = None
    timeout = httpx.Timeout(60.0, connect=10.0)
    backoff_delays = [1.5, 3.0, 5.0]
    with httpx.Client(timeout=timeout) as client:
        for upload_url in candidate_urls:
            for attempt in range(4):
                try:
                    if attempt > 0:
                        _, headers, body = _prepare_upload_request(
                            file_bytes=file_bytes,
                            filename=filename,
                            mime_type=mime_type,
                            target_folder_id=target_folder_id
                        )
                    resp = client.post(upload_url, content=body, headers=headers)
                    if 200 <= resp.status_code < 300:
                        parsed = _parse_upload_success(upload_url, resp.json(), filename, mime_type, len(file_bytes))
                        if parsed:
                            return parsed
                    else:
                        last_error = f"HTTP {resp.status_code}: {resp.text[:300]}"
                        if resp.status_code in (404, 405):
                            break
                        if resp.status_code in (400, 429, 500, 502, 503, 504) and attempt < 3:
                            time.sleep(backoff_delays[attempt])
                            continue
                        print(f"[VNAI Drive Error] {upload_url} -> {last_error}")
                        break
                except Exception as ex:
                    last_error = str(ex)
                    if attempt < 3:
                        time.sleep(backoff_delays[attempt])
                        continue
                    break

    print(f"[VNAI Drive Upload Failed]: {last_error}")
    return None


def fetch_file_binary(file_id: str, provider_file_id: Optional[str] = None) -> Optional[Tuple[bytes, str]]:
    """
    Tải trực tiếp nội dung nhị phân của tệp từ drive.vn-ai.cloud hoặc CDN lưu trữ
    để máy chủ EduShare trả thẳng cho người dùng (người dùng KHÔNG BAO GIỜ bị chuyển hướng
    hay mở trang web edushare/hcdrive).
    Trả về: (bytes, mime_type)
    """
    headers = get_auth_headers()
    api_urls, cdn_urls = _build_download_candidates(file_id, provider_file_id)
    timeout = httpx.Timeout(30.0, connect=10.0)

    with httpx.Client(timeout=timeout, follow_redirects=True) as client:
        for dl_url in api_urls:
            try:
                resp = client.get(dl_url, headers=headers)
                if resp.status_code == 200 and resp.content:
                    mime = resp.headers.get("Content-Type", "application/octet-stream")
                    return resp.content, mime
            except Exception:
                pass

        for cdn_url in cdn_urls:
            try:
                resp = client.get(cdn_url, headers={"User-Agent": "Mozilla/5.0"})
                mime = resp.headers.get("Content-Type", "application/octet-stream")
                if resp.status_code == 200 and _is_valid_cdn_payload(resp.content, mime):
                    return resp.content, mime
            except Exception:
                pass

    return None


def delete_from_vnai_drive(file_id: str, provider_file_id: Optional[str] = None) -> bool:
    """
    Xóa tệp khỏi drive.vn-ai.cloud khi hết hạn lưu trữ 60 ngày hoặc người dùng xóa
    """
    if not file_id:
        return False

    base_url = get_env_var("VNAI_DRIVE_BASE_URL", VNAI_DRIVE_BASE_URL)
    headers = get_auth_headers()
    del_urls = [
        f"{base_url}/files/{file_id}",
        f"https://drive.vn-ai.cloud/api/files/{file_id}"
    ]
    deleted = False

    with httpx.Client(timeout=httpx.Timeout(12.0, connect=5.0)) as client:
        for u in del_urls:
            try:
                resp = client.delete(u, headers=headers)
                if resp.status_code in (200, 204):
                    print(f"[VNAI Drive Delete]: Đã xóa file ID {file_id} trên drive.vn-ai.cloud")
                    deleted = True
                    break
            except Exception:
                pass

        try:
            perm_url = f"{base_url}/files/batch/permanent"
            h = dict(headers)
            h["Content-Type"] = "application/json"
            client.request("DELETE", perm_url, json={"fileIds": [file_id]}, headers=h)
        except Exception:
            pass

    return deleted
