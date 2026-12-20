// 树冠的轮廓。彩灯、针叶、挂饰和点击判定都以这里的函数为准，保证它们贴合同一棵树。
export const TREE = {
  base: 0.5, // 树冠最低处
  top: 4.35, // 树冠最高处（星的底座在这里）
  radius: 1.5,
  tiers: 7,
};

// 树冠在高度 y 处的半径：上窄下宽，每一层略微向外鼓，轮廓才不会是生硬的三角形。
export function crownRadius(y) {
  const t = Math.min(1, Math.max(0, (y - TREE.base) / (TREE.top - TREE.base)));
  const cone = Math.pow(1 - t, 0.92);
  const tier = 1 + 0.05 * Math.cos(t * Math.PI * 2 * TREE.tiers);
  return TREE.radius * cone * tier;
}
