function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function protectMathAndCode(rawMarkdown) {
  const stash = [];
  const put = (val) => {
    const token = `@@MATHSTASH${stash.length}@@`;
    stash.push(val);
    return token;
  };

  let text = rawMarkdown || "";
  text = text.replace(/```[\s\S]*?```/g, (m) => put(m));
  text = text.replace(/`[^`\n]+`/g, (m) => put(m));
  text = text.replace(/\$\$[\s\S]*?\$\$/g, (m) => put(m));
  text = text.replace(/\\\[[\s\S]*?\\\]/g, (m) => put(m));
  text = text.replace(/\\\([\s\S]*?\\\)/g, (m) => put(m));
  text = text.replace(/(?<!\\)\$(?!\s)([^$\n]+?)(?<!\s)\$/g, (m) => put(m));
  return { text, stash };
}

function restoreStashed(html, stash) {
  return html.replace(/@@MATHSTASH(\d+)@@/g, (_, idx) => {
    const original = stash[Number(idx)] ?? "";
    if (original.startsWith("```") || original.startsWith("`")) return original;
    return escapeHtml(original);
  });
}

function simpleFallbackMarkdown(md) {
  return md
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/^### (.*)$/gm, "<h3>$1</h3>")
    .replace(/^## (.*)$/gm, "<h2>$1</h2>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/\n\n/g, "</p><p>")
    .replace(/\n/g, "<br/>");
}

export function renderSolutionHtml(rawText) {
  const { text, stash } = protectMathAndCode(rawText);
  if (window.marked && typeof window.marked.parse === "function") {
    const withCodeRestored = text.replace(/@@MATHSTASH(\d+)@@/g, (token, idx) => {
      const val = stash[Number(idx)] ?? "";
      return val.startsWith("```") || val.startsWith("`") ? val : token;
    });
    const parsedHtml = window.marked.parse(withCodeRestored, { breaks: true, gfm: true });
    return restoreStashed(parsedHtml, stash);
  }
  return `<p>${restoreStashed(simpleFallbackMarkdown(text), stash)}</p>`;
}

export function enhanceSolutionDom(container, onCopyNotify) {
  if (!container) return;

  // Render KaTeX formulas
  if (typeof window.renderMathInElement === "function") {
    try {
      window.renderMathInElement(container, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "\\[", right: "\\]", display: true },
          { left: "$", right: "$", display: false },
          { left: "\\(", right: "\\)", display: false },
        ],
        throwOnError: false,
        strict: false,
      });
    } catch {
      // ignore partial streaming math
    }
  }

  // Group Gauth 3-part solution sections
  const children = Array.from(container.children);
  const hasGauthHeading = children.some(
    (node) => node.tagName === "H3" && /Đáp án|Lời giải|Kiến thức/i.test(node.textContent || "")
  );

  if (hasGauthHeading) {
    const fragment = document.createDocumentFragment();
    let currentSection = null;

    for (const node of children) {
      if (node.tagName === "H3") {
        const title = node.textContent || "";
        let variant = "";
        if (/Đáp án/i.test(title)) variant = "answer";
        else if (/Lời giải/i.test(title)) variant = "steps";
        else if (/Kiến thức/i.test(title)) variant = "knowledge";

        if (variant) {
          currentSection = document.createElement("div");
          currentSection.className = `gauth-section ${variant}`;
          node.classList.add("gauth-section-title");
          currentSection.appendChild(node);
          fragment.appendChild(currentSection);
          continue;
        }
        currentSection = null;
      }

      if (node.tagName === "HR") {
        currentSection = null;
        continue;
      }

      if (currentSection) {
        currentSection.appendChild(node);
      } else {
        fragment.appendChild(node);
      }
    }

    container.innerHTML = "";
    container.appendChild(fragment);
  }

  // Wrap <pre> code blocks with Copy button
  container.querySelectorAll("pre").forEach((pre) => {
    if (pre.parentElement?.classList.contains("code-block-wrap")) return;
    const codeEl = pre.querySelector("code");
    const langMatch = codeEl?.className?.match(/language-([a-zA-Z0-9_+-]+)/);
    const lang = langMatch ? langMatch[1] : "code";

    const wrap = document.createElement("div");
    wrap.className = "code-block-wrap";

    const header = document.createElement("div");
    header.className = "code-block-header";
    const span = document.createElement("span");
    span.textContent = lang;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "copy-code-btn";
    btn.textContent = "Sao chép";
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(codeEl?.textContent || pre.textContent || "");
        btn.textContent = "Đã chép ✓";
        onCopyNotify?.("Đã sao chép mã nguồn!");
        setTimeout(() => {
          btn.textContent = "Sao chép";
        }, 1500);
      } catch {
        onCopyNotify?.("Không thể sao chép.");
      }
    });

    header.appendChild(span);
    header.appendChild(btn);
    pre.parentNode.insertBefore(wrap, pre);
    wrap.appendChild(header);
    wrap.appendChild(pre);
  });
}
