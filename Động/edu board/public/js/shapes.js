export const SHAPE_LIST = [
  {
    id: 'line',
    label: 'Đường thẳng',
    key: 'L',
    svg: '<line x1="5" y1="19" x2="19" y2="5"/>',
  },
  {
    id: 'arrow',
    label: 'Mũi tên',
    key: 'A',
    svg: '<line x1="5" y1="19" x2="19" y2="5"/><polyline points="10 5 19 5 19 14"/>',
  },
  {
    id: 'double_arrow',
    label: 'Mũi tên 2 chiều',
    svg: '<line x1="5" y1="19" x2="19" y2="5"/><polyline points="12 5 19 5 19 12"/><polyline points="5 12 5 19 12 19"/>',
  },
  {
    id: 'axes',
    label: 'Trục tọa độ Oxy',
    svg: '<line x1="3" y1="12" x2="21" y2="12"/><line x1="12" y1="21" x2="12" y2="3"/><polyline points="18 9 21 12 18 15"/><polyline points="9 6 12 3 15 6"/>',
  },
  {
    id: 'rect',
    label: 'Chữ nhật',
    key: 'R',
    svg: '<rect x="4" y="6" width="16" height="12"/>',
  },
  {
    id: 'round_rect',
    label: 'Bo góc',
    svg: '<rect x="4" y="6" width="16" height="12" rx="3.5"/>',
  },
  {
    id: 'ellipse',
    label: 'Tròn / Elip',
    key: 'O',
    svg: '<circle cx="12" cy="12" r="8"/>',
  },
  {
    id: 'triangle',
    label: 'Tam giác',
    svg: '<polygon points="12 4 20 19 4 19"/>',
  },
  {
    id: 'right_triangle',
    label: 'Tam giác vuông',
    svg: '<polygon points="5 4 5 19 20 19"/><polyline points="5 15 9 15 9 19"/>',
  },
  {
    id: 'diamond',
    label: 'Hình thoi',
    svg: '<polygon points="12 3 21 12 12 21 3 12"/>',
  },
  {
    id: 'parallelogram',
    label: 'Bình hành',
    svg: '<polygon points="8 6 21 6 16 18 3 18"/>',
  },
  {
    id: 'trapezoid',
    label: 'Hình thang',
    svg: '<polygon points="7 6 17 6 21 18 3 18"/>',
  },
  {
    id: 'pentagon',
    label: 'Ngũ giác',
    svg: '<polygon points="12 3 21 10 17.5 20 6.5 20 3 10"/>',
  },
  {
    id: 'hexagon',
    label: 'Lục giác',
    svg: '<polygon points="12 3 20 7.5 20 16.5 12 21 4 16.5 4 7.5"/>',
  },
  {
    id: 'star',
    label: 'Ngôi sao',
    svg: '<polygon points="12 3 14.8 8.8 21 9.6 16.5 14 17.6 20 12 17 6.4 20 7.5 14 3 9.6 9.2 8.8"/>',
  },
  {
    id: 'cylinder',
    label: 'Hình trụ',
    svg: '<ellipse cx="12" cy="6.5" rx="7" ry="2.8"/><path d="M5 6.5v11c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8v-11"/>',
  },
  {
    id: 'cube',
    label: 'Hình hộp 3D',
    svg: '<rect x="4" y="8" width="11" height="11"/><path d="M4 8l5-4h11v11l-5 4M15 8l5-4"/>',
  },
];

export function findShape(id) {
  return SHAPE_LIST.find((item) => item.id === id) || null;
}
