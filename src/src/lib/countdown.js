// 距离圣诞节还有几天，返回一句给界面用的中文。
export function christmasCountdown(now = new Date()) {
  const year = now.getFullYear();
  const day = 86400000;
  const today = new Date(year, now.getMonth(), now.getDate()).getTime();
  const target = new Date(year, 11, 25).getTime();
  const days = Math.round((target - today) / day);
  if (days === 0) return '今天是圣诞节';
  if (days === 1) return '明天就是圣诞节';
  if (days > 1) return `距离圣诞节还有 ${days} 天`;
  const next = new Date(year + 1, 11, 25).getTime();
  return `距离圣诞节还有 ${Math.round((next - today) / day)} 天`;
}
