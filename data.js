/**
 * 闻见 SCENTSYN — 香气数据层
 * 4 大调 × 4 子调 = 16 个香型；70+ 香原料；16 套声景与画面预设。
 * 所有参数均为可解释的感官描述量，不构成功效宣称。
 */

/** 浓度档位：影响留香倍率与香气投射 */
export const CONCENTRATIONS = [
  { id: 'edc', zh: '古龙水', en: 'Eau de Cologne', pct: '3–5%', factor: 0.55, diffusion: 1.18, note: '清透、贴肤，适合夏日与补喷' },
  { id: 'edt', zh: '淡香水', en: 'Eau de Toilette', pct: '8–12%', factor: 0.82, diffusion: 1.06, note: '日常通勤的平衡点' },
  { id: 'edp', zh: '淡香精', en: 'Eau de Parfum', pct: '15–20%', factor: 1.15, diffusion: 0.96, note: '结构与留香最完整' },
  { id: 'parfum', zh: '香精', en: 'Parfum', pct: '20–30%', factor: 1.45, diffusion: 0.86, note: '贴肤的浓缩叙事，少量即可' },
  { id: 'extrait', zh: '浓香精', en: 'Extrait de Parfum', pct: '30%+', factor: 1.72, diffusion: 0.78, note: '高浓度，留香最长，扩散收敛' },
];

/**
 * 香原料字典
 * traits: [warmth 0冷-1暖, weight 厚重, bright 明亮, sweet 甜, volatility 挥发, fixative 定香, power 强度]
 */
const NOTE_ROWS = [
  // 柑橘
  ['bergamot', '佛手柑|香柠檬|贝加莫', 'bergamot|bergamotto', 'citrus', [0.15, 0.25, 0.8, 0.35, 0.95, 0.05, 0.75]],
  ['lemon', '柠檬', 'lemon', 'citrus', [0.1, 0.2, 0.85, 0.3, 0.95, 0.03, 0.7]],
  ['grapefruit', '葡萄柚|西柚', 'grapefruit|pomelo', 'citrus', [0.18, 0.32, 0.78, 0.4, 0.9, 0.05, 0.65]],
  ['orange', '甜橙|橙', 'orange|sweet orange', 'citrus', [0.38, 0.3, 0.7, 0.6, 0.85, 0.05, 0.6]],
  ['lime', '青柠|莱姆', 'lime', 'citrus', [0.1, 0.2, 0.8, 0.35, 0.95, 0.03, 0.62]],
  ['petitgrain', '苦橙叶', 'petitgrain', 'citrus', [0.2, 0.3, 0.65, 0.25, 0.8, 0.08, 0.55]],
  ['mandarin', '橘子|蜜橘', 'mandarin', 'citrus', [0.42, 0.32, 0.72, 0.65, 0.85, 0.06, 0.58]],
  ['yuzu', '柚子|香柚', 'yuzu', 'citrus', [0.12, 0.22, 0.82, 0.4, 0.92, 0.03, 0.6]],

  // 绿意 / 水生
  ['galbanum', '白松香|波斯树脂', 'galbanum', 'green', [-0.1, 0.5, 0.5, 0.1, 0.6, 0.15, 0.55]],
  ['blackcurrant-leaf', '黑加仑叶|黑醋栗叶', 'blackcurrant leaf|cassis leaf', 'green', [-0.05, 0.4, 0.5, 0.35, 0.65, 0.12, 0.5]],
  ['basil', '罗勒|九层塔', 'basil', 'green', [0.12, 0.3, 0.6, 0.2, 0.75, 0.1, 0.5]],
  ['mint', '薄荷', 'mint|peppermint', 'green', [-0.3, 0.15, 0.7, 0.25, 0.9, 0.03, 0.5]],
  ['cucumber', '黄瓜|青瓜', 'cucumber', 'green', [-0.25, 0.1, 0.6, 0.2, 0.9, 0.02, 0.4]],
  ['tomato-leaf', '番茄叶', 'tomato leaf', 'green', [-0.1, 0.35, 0.45, 0.15, 0.6, 0.15, 0.5]],
  ['fig-leaf', '无花果叶', 'fig leaf', 'green', [0.08, 0.45, 0.45, 0.35, 0.55, 0.15, 0.5]],
  ['lily-valley', '铃兰', 'lily of the valley|muguet', 'green', [-0.05, 0.3, 0.7, 0.5, 0.6, 0.1, 0.55]],
  ['violet-leaf', '紫罗兰叶', 'violet leaf', 'green', [-0.2, 0.35, 0.5, 0.2, 0.55, 0.2, 0.5]],
  ['sea-salt', '海盐', 'sea salt|salt', 'aquatic', [-0.15, 0.15, 0.6, 0.1, 0.7, 0.1, 0.55]],
  ['seaweed', '海藻|海带', 'seaweed|algae', 'aquatic', [-0.1, 0.45, 0.4, 0.15, 0.5, 0.25, 0.45]],
  ['ambergris', '龙涎|龙涎香', 'ambergris|ambroxan', 'aquatic', [0.35, 0.6, 0.55, 0.3, 0.25, 0.8, 0.65]],
  ['rain', '雨水|雨后空气', 'rain|petrichor', 'aquatic', [-0.25, 0.1, 0.55, 0.1, 0.95, 0.0, 0.35]],
  ['lotus', '莲花|荷', 'lotus', 'aquatic', [-0.1, 0.3, 0.65, 0.45, 0.5, 0.2, 0.45]],

  // 茶
  ['white-tea', '白茶', 'white tea', 'tea', [0.0, 0.25, 0.6, 0.3, 0.6, 0.2, 0.45]],
  ['oolong', '乌龙|铁观音', 'oolong', 'tea', [0.22, 0.4, 0.5, 0.4, 0.45, 0.25, 0.5]],
  ['green-tea', '绿茶', 'green tea', 'tea', [-0.15, 0.2, 0.6, 0.25, 0.55, 0.15, 0.4]],
  ['black-tea', '红茶', 'black tea', 'tea', [0.32, 0.45, 0.4, 0.35, 0.4, 0.3, 0.5]],
  ['cardamom', '小豆蔻', 'cardamom', 'spice', [0.25, 0.4, 0.55, 0.3, 0.5, 0.25, 0.5]],
  ['sage', '鼠尾草|快乐鼠尾草', 'sage|clary sage', 'green', [0.18, 0.35, 0.5, 0.15, 0.7, 0.12, 0.5]],

  // 花香
  ['jasmine', '茉莉|素馨', 'jasmine', 'floral', [0.3, 0.5, 0.65, 0.7, 0.55, 0.25, 0.7]],
  ['gardenia', '栀子|栀子花', 'gardenia', 'floral', [0.3, 0.55, 0.65, 0.75, 0.5, 0.25, 0.72]],
  ['tuberose', '晚香玉|夜来香', 'tuberose', 'floral', [0.35, 0.7, 0.55, 0.8, 0.4, 0.35, 0.8]],
  ['neroli', '橙花', 'neroli', 'floral', [0.25, 0.4, 0.7, 0.55, 0.65, 0.2, 0.65]],
  ['rose', '玫瑰|大马士革玫瑰', 'rose|damask rose', 'floral', [0.45, 0.55, 0.6, 0.65, 0.5, 0.35, 0.75]],
  ['geranium', '天竺葵', 'geranium', 'floral', [0.3, 0.5, 0.55, 0.4, 0.55, 0.3, 0.6]],
  ['iris', '鸢尾', 'iris', 'floral', [-0.1, 0.6, 0.55, 0.3, 0.35, 0.45, 0.6]],
  ['orris', '鸢尾根|奥里斯', 'orris|orris root', 'floral', [-0.05, 0.65, 0.5, 0.25, 0.3, 0.5, 0.65]],
  ['violet', '紫罗兰', 'violet', 'floral', [0.05, 0.45, 0.55, 0.5, 0.45, 0.35, 0.55]],
  ['mimosa', '含羞草|金合欢', 'mimosa', 'floral', [0.2, 0.4, 0.65, 0.6, 0.45, 0.3, 0.5]],
  ['osmanthus', '桂花', 'osmanthus', 'floral', [0.45, 0.5, 0.65, 0.75, 0.5, 0.3, 0.65]],
  ['ylang', '依兰|依兰依兰', 'ylang ylang|ylang', 'floral', [0.5, 0.7, 0.5, 0.8, 0.35, 0.4, 0.7]],
  ['honey', '蜂蜜', 'honey', 'gourmand', [0.55, 0.6, 0.55, 0.9, 0.3, 0.55, 0.6]],
  ['apricot', '杏|杏子', 'apricot', 'gourmand', [0.35, 0.3, 0.65, 0.8, 0.6, 0.1, 0.45]],
  ['pear', '梨|雪梨', 'pear', 'gourmand', [0.15, 0.2, 0.7, 0.7, 0.7, 0.05, 0.45]],
  ['lychee', '荔枝', 'lychee', 'gourmand', [0.3, 0.25, 0.7, 0.85, 0.65, 0.05, 0.5]],
  ['peach', '白桃|桃', 'peach|white peach', 'gourmand', [0.35, 0.3, 0.68, 0.8, 0.6, 0.08, 0.48]],
  ['pink-pepper', '粉红胡椒', 'pink pepper|pink peppercorn', 'spice', [0.3, 0.35, 0.7, 0.35, 0.7, 0.15, 0.55]],

  // 树脂 / 东方
  ['amber', '琥珀', 'amber', 'resin', [0.7, 0.85, 0.45, 0.6, 0.25, 0.9, 0.85]],
  ['labdanum', '劳丹脂|岩蔷薇', 'labdanum', 'resin', [0.65, 0.8, 0.3, 0.4, 0.25, 0.85, 0.75]],
  ['myrrh', '没药', 'myrrh', 'resin', [0.6, 0.8, 0.3, 0.35, 0.25, 0.85, 0.7]],
  ['frankincense', '乳香', 'frankincense|olibanum', 'resin', [0.5, 0.7, 0.45, 0.2, 0.35, 0.75, 0.65]],
  ['benzoin', '安息香', 'benzoin', 'resin', [0.65, 0.85, 0.35, 0.7, 0.2, 0.9, 0.7]],
  ['vanilla', '香草|香荚兰', 'vanilla', 'gourmand', [0.7, 0.8, 0.4, 0.9, 0.2, 0.85, 0.8]],
  ['tonka', '零陵香豆|顿加豆', 'tonka|tonka bean', 'gourmand', [0.6, 0.75, 0.35, 0.8, 0.25, 0.85, 0.7]],
  ['saffron', '藏红花|番红花', 'saffron', 'spice', [0.4, 0.55, 0.55, 0.3, 0.45, 0.45, 0.6]],
  ['incense', '焚香|线香', 'incense|smoke', 'resin', [0.55, 0.75, 0.35, 0.15, 0.4, 0.7, 0.7]],
  ['leather', '皮革', 'leather|suede', 'leather', [0.55, 0.8, 0.25, 0.2, 0.3, 0.8, 0.75]],
  ['plum', '李子|梅', 'plum', 'gourmand', [0.45, 0.5, 0.4, 0.7, 0.55, 0.2, 0.5]],
  ['black-pepper', '黑胡椒', 'black pepper', 'spice', [0.4, 0.45, 0.55, 0.2, 0.65, 0.2, 0.5]],
  ['cinnamon', '肉桂|桂皮', 'cinnamon', 'spice', [0.75, 0.7, 0.45, 0.5, 0.45, 0.5, 0.65]],
  ['clove', '丁香', 'clove', 'spice', [0.65, 0.65, 0.4, 0.4, 0.4, 0.55, 0.6]],
  ['patchouli', '广藿香|藿香', 'patchouli', 'wood', [0.35, 0.8, 0.2, 0.3, 0.2, 0.9, 0.8]],

  // 木质 / 麝香
  ['cedar', '雪松', 'cedar|cedarwood', 'wood', [-0.05, 0.7, 0.4, 0.15, 0.2, 0.9, 0.7]],
  ['sandalwood', '檀香', 'sandalwood', 'wood', [0.5, 0.75, 0.4, 0.5, 0.15, 0.9, 0.7]],
  ['vetiver', '香根草|岩兰草', 'vetiver', 'wood', [0.1, 0.8, 0.3, 0.15, 0.2, 0.9, 0.7]],
  ['fir', '冷杉', 'fir|balsam fir', 'wood', [-0.25, 0.75, 0.35, 0.1, 0.3, 0.8, 0.65]],
  ['juniper', '杜松|杜松子', 'juniper', 'wood', [-0.15, 0.5, 0.4, 0.2, 0.5, 0.4, 0.5]],
  ['guaiac', '愈创木', 'guaiac|guaiac wood', 'wood', [0.4, 0.8, 0.25, 0.2, 0.2, 0.9, 0.65]],
  ['birch-tar', '桦木焦油', 'birch tar', 'wood', [0.45, 0.9, 0.15, 0.1, 0.3, 0.85, 0.8]],
  ['moss', '苔藓|橡苔', 'moss|oakmoss', 'wood', [-0.15, 0.7, 0.25, 0.05, 0.25, 0.9, 0.55]],
  ['soil', '泥土|湿土', 'soil|earth', 'wood', [0.05, 0.75, 0.1, 0.05, 0.3, 0.8, 0.5]],
  ['white-musk', '白麝香', 'white musk', 'musk', [0.25, 0.4, 0.5, 0.4, 0.2, 0.95, 0.5]],
  ['musk', '麝香', 'musk', 'musk', [0.4, 0.55, 0.35, 0.35, 0.18, 0.95, 0.55]],
  ['milk', '牛奶|乳香调', 'milk|milky', 'gourmand', [0.4, 0.5, 0.5, 0.75, 0.3, 0.6, 0.45]],
  ['almond', '杏仁', 'almond', 'gourmand', [0.5, 0.5, 0.45, 0.85, 0.35, 0.6, 0.5]],
  ['smoke', '烟熏', 'smoke|smoky', 'wood', [0.4, 0.7, 0.3, 0.05, 0.35, 0.75, 0.65]],
];

export const NOTES = {};
for (const [id, zh, en, family, t] of NOTE_ROWS) {
  NOTES[id] = {
    id,
    zh: zh.split('|')[0],
    aliases: [...zh.split('|'), ...en.split('|')].map((s) => s.trim().toLowerCase()),
    en: en.split('|')[0],
    family,
    warmth: t[0], weight: t[1], bright: t[2], sweet: t[3],
    volatility: t[4], fixative: t[5], power: t[6],
  };
}
export const NOTE_LIST = Object.values(NOTES);

/** 香原料分组（用于调香台的香原料面板） */
export const NOTE_GROUPS = [
  { id: 'citrus', zh: '柑橘', color: '#e8c569' },
  { id: 'green', zh: '绿意', color: '#8fbe7a' },
  { id: 'aquatic', zh: '水生', color: '#7fc4cf' },
  { id: 'tea', zh: '茶', color: '#b7a880' },
  { id: 'floral', zh: '花香', color: '#d98fac' },
  { id: 'resin', zh: '树脂', color: '#c98b3a' },
  { id: 'wood', zh: '木质', color: '#9a7b5a' },
  { id: 'spice', zh: '辛香', color: '#c46a4a' },
  { id: 'gourmand', zh: '美食', color: '#d9a05b' },
  { id: 'musk', zh: '麝香', color: '#b9b3a8' },
  { id: 'leather', zh: '皮革', color: '#8a5a44' },
];

/** 动态画面预设：mode 决定着色器形态，palette/params 决定气质 */
export const SCENES = {
  'caustic-tide': { id: 'caustic-tide', name: '水光', mode: 'caustic', palette: ['#03141a', '#0b6b6b', '#7fe3d4', '#e6fffa'], flow: 0.55, density: 0.6, scale: 1.1, softness: 0.5 },
  'forest-moss': { id: 'forest-moss', name: '苔林', mode: 'forest', palette: ['#07120c', '#1d3b2a', '#7fae7a', '#dce8bb'], flow: 0.25, density: 0.7, scale: 1.0, softness: 0.65 },
  'smoke-tea': { id: 'smoke-tea', name: '茶烟', mode: 'smoke', palette: ['#14100c', '#4a3a28', '#b99a6b', '#f4e6c8'], flow: 0.35, density: 0.45, scale: 0.9, softness: 0.8 },
  'salt-horizon': { id: 'salt-horizon', name: '海平线', mode: 'salt', palette: ['#05101a', '#1c4d63', '#8fc7d8', '#eef9fc'], flow: 0.6, density: 0.5, scale: 1.2, softness: 0.55 },
  'bokeh-petal': { id: 'bokeh-petal', name: '花雾', mode: 'bokeh', palette: ['#170b12', '#5a2740', '#d987a8', '#ffe6f0'], flow: 0.3, density: 0.75, scale: 1.0, softness: 0.9 },
  'silk-rose': { id: 'silk-rose', name: '丝绒', mode: 'silk', palette: ['#1a0710', '#6b1f3a', '#c96b89', '#ffdde6'], flow: 0.45, density: 0.55, scale: 0.95, softness: 0.7 },
  'ink-powder': { id: 'ink-powder', name: '粉墨', mode: 'ink', palette: ['#101018', '#3b3b52', '#a9a9c9', '#f2efff'], flow: 0.2, density: 0.4, scale: 0.85, softness: 0.85 },
  'bokeh-honey': { id: 'bokeh-honey', name: '蜜光', mode: 'bokeh', palette: ['#1a1005', '#6b4512', '#e0a63c', '#ffefcb'], flow: 0.35, density: 0.7, scale: 1.05, softness: 0.85 },
  'aurora-amber': { id: 'aurora-amber', name: '极光', mode: 'aurora', palette: ['#07050f', '#2b1f4a', '#c98b3a', '#ffe9bd'], flow: 0.4, density: 0.55, scale: 1.3, softness: 0.6 },
  'smoke-incense': { id: 'smoke-incense', name: '香篆', mode: 'smoke', palette: ['#0e0c0a', '#3a2f24', '#8a6a3f', '#ead8b6'], flow: 0.28, density: 0.35, scale: 0.8, softness: 0.9 },
  'fluid-dark': { id: 'fluid-dark', name: '暗涌', mode: 'fluid', palette: ['#0b0710', '#2c1633', '#7a3f6d', '#e6bcdd'], flow: 0.5, density: 0.6, scale: 1.0, softness: 0.65 },
  'silk-leather': { id: 'silk-leather', name: '皮影', mode: 'silk', palette: ['#120a07', '#3d2418', '#9a5f3c', '#f0d0af'], flow: 0.38, density: 0.5, scale: 0.9, softness: 0.55 },
  'forest-fog': { id: 'forest-fog', name: '冷雾杉', mode: 'forest', palette: ['#060e12', '#1b3340', '#6d92a3', '#e2edf2'], flow: 0.22, density: 0.65, scale: 1.05, softness: 0.8 },
  'ink-milk': { id: 'ink-milk', name: '奶墨', mode: 'ink', palette: ['#131110', '#4a4038', '#bda78f', '#fbf2e3'], flow: 0.18, density: 0.35, scale: 0.9, softness: 0.9 },
  'rain-glass': { id: 'rain-glass', name: '雨窗', mode: 'rain', palette: ['#060d10', '#1a3b3f', '#6fa39c', '#e4f2ec'], flow: 0.65, density: 0.8, scale: 1.1, softness: 0.5 },
  'ember-fire': { id: 'ember-fire', name: '火塘', mode: 'ember', palette: ['#120604', '#4a1a0c', '#d0662a', '#ffd88f'], flow: 0.5, density: 0.6, scale: 1.0, softness: 0.45 },
};

/**
 * 16 个香型（四大调 × 四子调）
 * notes: 前 / 中 / 后调原料 id
 */
export const SCENTS = [
  {
    id: 'citrus-salt', family: 'fresh', name: '海盐柑橘', en: 'Salt Citrus',
    tagline: '海风把柑橘的棱角磨圆',
    story: '佛手柑切开的一瞬，海盐落在皮肤上。微咸的水汽把柑橘的锐利收拢，留下干净、透明的白麝香尾音。',
    notes: { top: ['bergamot', 'lemon', 'sea-salt'], heart: ['neroli', 'sage'], base: ['white-musk', 'cedar'] },
    traits: { warmth: 0.38, weight: 0.3, bright: 0.86, sweet: 0.35, diffusion: 0.8, longevity: 5.5 },
    scene: 'caustic-tide',
    music: { root: 62, scale: 'majorPentatonic', tempo: 96, timbre: 'marimba' },
    keywords: ['清爽', '海风', '柑橘', '夏天', '干净'],
    productId: 'p-salt-citrus',
  },
  {
    id: 'green-stem', family: 'fresh', name: '绿意茎叶', en: 'Green Stem',
    tagline: '折断一段刚长出的茎',
    story: '白松香的苦绿与黑加仑叶的酸涩，是植物被折断时的汁液。苔藓在底部托住它，像雨后的石阶。',
    notes: { top: ['galbanum', 'blackcurrant-leaf', 'lime'], heart: ['fig-leaf', 'lily-valley'], base: ['moss', 'vetiver'] },
    traits: { warmth: 0.32, weight: 0.42, bright: 0.62, sweet: 0.2, diffusion: 0.6, longevity: 5 },
    scene: 'forest-moss',
    music: { root: 60, scale: 'dorian', tempo: 84, timbre: 'pluck' },
    keywords: ['绿意', '植物', '苦涩', '苔藓', '雨后'],
    productId: 'p-green-stem',
  },
  {
    id: 'tea-bergamot', family: 'fresh', name: '茶烟佛手', en: 'Tea & Bergamot',
    tagline: '一杯被雾气笼罩的乌龙',
    story: '佛手柑的亮光落在白茶的柔雾上，乌龙与鸢尾根把茶汤拉出一点粉质的厚度。适合清晨与长时间独处。',
    notes: { top: ['bergamot', 'white-tea', 'petitgrain'], heart: ['oolong', 'jasmine', 'cardamom'], base: ['white-musk', 'cedar', 'orris'] },
    traits: { warmth: 0.45, weight: 0.4, bright: 0.62, sweet: 0.35, diffusion: 0.6, longevity: 6 },
    scene: 'smoke-tea',
    music: { root: 65, scale: 'majorPentatonic', tempo: 76, timbre: 'bell' },
    keywords: ['茶', '佛手柑', '温柔', '书卷', '通勤'],
    productId: 'p-tea-bergamot',
  },
  {
    id: 'salt-breeze', family: 'fresh', name: '海盐微风', en: 'Salt Breeze',
    tagline: '毛巾、皮肤与午后的风',
    story: '西瓜与黄瓜水给出近乎透明的湿润感，莲花与海藻浮在中段，龙涎把咸味留在皮肤上很久。',
    notes: { top: ['sea-salt', 'cucumber', 'mint'], heart: ['lotus', 'seaweed', 'lily-valley'], base: ['ambergris', 'white-musk', 'cedar'] },
    traits: { warmth: 0.3, weight: 0.24, bright: 0.8, sweet: 0.25, diffusion: 0.75, longevity: 4.5 },
    scene: 'salt-horizon',
    music: { root: 64, scale: 'lydian', tempo: 88, timbre: 'glass' },
    keywords: ['水生', '咸', '干净', '洗衣', '夏天'],
    productId: 'p-salt-breeze',
  },

  {
    id: 'white-petal', family: 'floral', name: '白花晨雾', en: 'White Petal',
    tagline: '清晨六点，栀子刚开',
    story: '栀子和茉莉的吲哚感被梨的清甜压住，晚香玉在中段慢慢放大。白麝香与檀香让白花不至於发闷。',
    notes: { top: ['gardenia', 'pear', 'neroli'], heart: ['jasmine', 'tuberose', 'lily-valley'], base: ['white-musk', 'sandalwood', 'vanilla'] },
    traits: { warmth: 0.52, weight: 0.55, bright: 0.7, sweet: 0.72, diffusion: 0.75, longevity: 7 },
    scene: 'bokeh-petal',
    music: { root: 65, scale: 'major', tempo: 72, timbre: 'celesta' },
    keywords: ['白花', '栀子', '茉莉', '温柔', '婚礼'],
    productId: 'p-white-petal',
  },
  {
    id: 'rose-velvet', family: 'floral', name: '玫瑰丝绒', en: 'Velvet Rose',
    tagline: '不开灯的房间里，玫瑰是暗的',
    story: '荔枝与粉红胡椒把玫瑰点亮，天竺葵带出一点青涩。广藿香与琥珀把花瓣压进丝绒，越往后越暗。',
    notes: { top: ['rose', 'lychee', 'pink-pepper'], heart: ['rose', 'geranium', 'violet'], base: ['patchouli', 'amber', 'musk'] },
    traits: { warmth: 0.6, weight: 0.62, bright: 0.58, sweet: 0.6, diffusion: 0.65, longevity: 8 },
    scene: 'silk-rose',
    music: { root: 62, scale: 'major', tempo: 68, timbre: 'strings' },
    keywords: ['玫瑰', '浓郁', '夜晚', '性感', '广藿香'],
    productId: 'p-rose-velvet',
  },
  {
    id: 'iris-powder', family: 'floral', name: '鸢尾粉雪', en: 'Iris Powder',
    tagline: '像把脸埋进一件干净的羊绒衫',
    story: '鸢尾根的粉感与紫罗兰叶的青气彼此摩擦，含羞草给出一点干燥的花粉。冷、克制、贴身。',
    notes: { top: ['orris', 'bergamot', 'violet-leaf'], heart: ['iris', 'violet', 'mimosa'], base: ['white-musk', 'cedar', 'vanilla'] },
    traits: { warmth: 0.42, weight: 0.6, bright: 0.6, sweet: 0.35, diffusion: 0.5, longevity: 7.5 },
    scene: 'ink-powder',
    music: { root: 63, scale: 'dorian', tempo: 60, timbre: 'piano' },
    keywords: ['粉感', '鸢尾', '干净', '羊绒', '克制'],
    productId: 'p-iris-powder',
  },
  {
    id: 'osmanthus-honey', family: 'floral', name: '桂花蜜雨', en: 'Osmanthus Honey',
    tagline: '十月的巷口，甜得很轻',
    story: '桂花与杏的果香被蜂蜜裹住，橙花让它保持通透。零陵香豆与檀香在尾部变成温热的皮肤气味。',
    notes: { top: ['osmanthus', 'apricot', 'neroli'], heart: ['osmanthus', 'honey', 'jasmine'], base: ['sandalwood', 'tonka', 'musk'] },
    traits: { warmth: 0.62, weight: 0.55, bright: 0.68, sweet: 0.8, diffusion: 0.7, longevity: 7 },
    scene: 'bokeh-honey',
    music: { root: 67, scale: 'majorPentatonic', tempo: 76, timbre: 'bell' },
    keywords: ['桂花', '甜', '秋天', '温柔', '东方'],
    productId: 'p-osmanthus',
  },

  {
    id: 'amber-night', family: 'oriental', name: '琥珀夜航', en: 'Amber Night',
    tagline: '深夜港口的灯，隔着水',
    story: '藏红花与粉红胡椒先亮一下，琥珀、劳丹脂与没药层层堆叠，香草与皮革把温度留在最深处。',
    notes: { top: ['bergamot', 'saffron', 'pink-pepper'], heart: ['amber', 'labdanum', 'myrrh'], base: ['vanilla', 'tonka', 'leather'] },
    traits: { warmth: 0.85, weight: 0.85, bright: 0.5, sweet: 0.65, diffusion: 0.7, longevity: 11 },
    scene: 'aurora-amber',
    music: { root: 57, scale: 'harmonicMinor', tempo: 64, timbre: 'oud' },
    keywords: ['琥珀', '浓郁', '夜晚', '东方', '性感'],
    productId: 'p-amber-night',
  },
  {
    id: 'incense-smoke', family: 'oriental', name: '香草焚香', en: 'Vanilla Incense',
    tagline: '寺庙关门后，香还在走',
    story: '乳香与焚香的干烟先升起，安息香与香草把烟变成奶质。愈创木在底部烧出一点焦。',
    notes: { top: ['frankincense', 'black-pepper', 'incense'], heart: ['vanilla', 'benzoin', 'guaiac'], base: ['sandalwood', 'musk', 'amber'] },
    traits: { warmth: 0.62, weight: 0.82, bright: 0.42, sweet: 0.3, diffusion: 0.55, longevity: 10 },
    scene: 'smoke-incense',
    music: { root: 55, scale: 'phrygian', tempo: 56, timbre: 'drone' },
    keywords: ['焚香', '烟熏', '禅', '东方', '沉静'],
    productId: 'p-incense',
  },
  {
    id: 'patchouli-rose', family: 'oriental', name: '广藿玫瑰', en: 'Patchouli Rose',
    tagline: '旧唱片店里的玫瑰',
    story: '玫瑰与黑加仑先甜后酸，广藿香的土感很快接管。皮革与香草让整体变得像一件穿旧的外套。',
    notes: { top: ['patchouli', 'rose', 'blackcurrant-leaf'], heart: ['rose', 'patchouli', 'leather'], base: ['vanilla', 'sandalwood', 'musk'] },
    traits: { warmth: 0.6, weight: 0.8, bright: 0.4, sweet: 0.45, diffusion: 0.5, longevity: 10 },
    scene: 'fluid-dark',
    music: { root: 58, scale: 'minor', tempo: 62, timbre: 'pluck' },
    keywords: ['广藿香', '玫瑰', '复古', '土地', '秋冬'],
    productId: 'p-patchouli-rose',
  },
  {
    id: 'leather-musk', family: 'oriental', name: '皮革麝香', en: 'Leather Musk',
    tagline: '皮手套内侧的温度',
    story: '藏红花与李子给皮革一点果脯的甜，鸢尾与玫瑰让硬朗变得贴身。麝香在最后收成体味。',
    notes: { top: ['saffron', 'leather', 'plum'], heart: ['leather', 'iris', 'rose'], base: ['musk', 'vanilla', 'sandalwood'] },
    traits: { warmth: 0.65, weight: 0.8, bright: 0.4, sweet: 0.35, diffusion: 0.5, longevity: 9 },
    scene: 'silk-leather',
    music: { root: 53, scale: 'phrygian', tempo: 58, timbre: 'bass' },
    keywords: ['皮革', '麝香', '成熟', '秋冬', '低调'],
    productId: 'p-leather-musk',
  },

  {
    id: 'cedar-fog', family: 'woody', name: '雪松冷雾', en: 'Cedar Fog',
    tagline: '清晨的杉木林，雾没有散',
    story: '杜松与佛手柑先划开冷空气，雪松与冷杉立起笔直的骨架。香根草与龙涎把雾留在皮肤上。',
    notes: { top: ['cedar', 'juniper', 'bergamot'], heart: ['cedar', 'fir', 'iris'], base: ['vetiver', 'white-musk', 'ambergris'] },
    traits: { warmth: 0.3, weight: 0.72, bright: 0.45, sweet: 0.2, diffusion: 0.45, longevity: 9 },
    scene: 'forest-fog',
    music: { root: 50, scale: 'minorPentatonic', tempo: 60, timbre: 'piano' },
    keywords: ['雪松', '冷', '木质', '雾', '中性'],
    productId: 'p-cedar-fog',
  },
  {
    id: 'sandal-milk', family: 'woody', name: '檀香奶木', en: 'Sandal Milk',
    tagline: '木头也可以有体温',
    story: '小豆蔻与杏仁把檀香磨得柔软，牛奶与鸢尾添上奶质。零陵香豆和香草把它变成贴身的暖。',
    notes: { top: ['sandalwood', 'cardamom', 'almond'], heart: ['sandalwood', 'milk', 'iris'], base: ['vanilla', 'tonka', 'musk'] },
    traits: { warmth: 0.62, weight: 0.75, bright: 0.42, sweet: 0.55, diffusion: 0.45, longevity: 9 },
    scene: 'ink-milk',
    music: { root: 55, scale: 'majorPentatonic', tempo: 64, timbre: 'marimba' },
    keywords: ['檀香', '奶香', '温暖', '贴肤', '禅'],
    productId: 'p-sandal-milk',
  },
  {
    id: 'moss-rain', family: 'woody', name: '雨后苔木', en: 'Moss After Rain',
    tagline: '雨停后，石头开始呼吸',
    story: '黑胡椒与雨水先制造湿冷的空气，苔藓、香根草与泥土在底部铺开。广藿香让绿意变得幽暗。',
    notes: { top: ['moss', 'rain', 'black-pepper'], heart: ['vetiver', 'moss', 'juniper'], base: ['patchouli', 'cedar', 'soil'] },
    traits: { warmth: 0.35, weight: 0.7, bright: 0.35, sweet: 0.1, diffusion: 0.4, longevity: 8 },
    scene: 'rain-glass',
    music: { root: 52, scale: 'dorian', tempo: 58, timbre: 'pluck' },
    keywords: ['苔藓', '雨', '湿木', '森林', '清冷'],
    productId: 'p-moss-rain',
  },
  {
    id: 'ember-wood', family: 'woody', name: '篝火烟木', en: 'Ember Wood',
    tagline: '火烧到只剩红的时候',
    story: '桦木焦油与烟熏先给出焦苦，愈创木、雪松维持骨架。琥珀与香草把火塘的余温留到第二天。',
    notes: { top: ['birch-tar', 'smoke', 'black-pepper'], heart: ['guaiac', 'cedar', 'incense'], base: ['amber', 'vanilla', 'leather'] },
    traits: { warmth: 0.7, weight: 0.9, bright: 0.28, sweet: 0.3, diffusion: 0.55, longevity: 11 },
    scene: 'ember-fire',
    music: { root: 48, scale: 'minor', tempo: 54, timbre: 'drone' },
    keywords: ['篝火', '烟熏', '木质', '冬天', '浓'],
    productId: 'p-ember-wood',
  },
];



export const FAMILIES = {
  fresh: { id: 'fresh', zh: '清新', en: 'Fresh', color: '#8fd3c7', blurb: '柑橘、绿意与水汽，像一次深呼吸。' },
  floral: { id: 'floral', zh: '花香', en: 'Floral', color: '#d98fac', blurb: '花瓣、粉感与蜜，围绕身体的一层柔光。' },
  oriental: { id: 'oriental', zh: '东方', en: 'Oriental / Amber', color: '#c98b3a', blurb: '树脂、辛香与烟，温度与时间的沉积。' },
  woody: { id: 'woody', zh: '木质', en: 'Woody', color: '#9a7b5a', blurb: '树干、苔藓与土，稳定而缓慢的骨架。' },
};

/**
 * 商品库：市面上的经典香水（非虚构），用于「智选」对照。
 * 价格为常见参考价（人民币），会随渠道/容量变化；链接为淘宝搜索，不是品牌官方活动。
 */
export const PRODUCTS = [
  { id: 'p-salt-citrus', scentId: 'citrus-salt', brand: 'Acqua di Parma', name: 'Colonia 古龙水', conc: 'edc', ml: 100, price: 1150, tag: '经典柑橘', note: '佛手柑、薰衣草与香根草，意式古龙的干净骨架。' },
  { id: 'p-green-stem', scentId: 'green-stem', brand: 'CHANEL', name: 'N°19 淡香精', conc: 'edp', ml: 50, price: 1350, tag: '绿西普', note: '白松香与鸢尾，冷绿、克制、带一点锋利。' },
  { id: 'p-tea-bergamot', scentId: 'tea-bergamot', brand: 'BVLGARI', name: 'Eau Parfumée au Thé Vert', conc: 'edc', ml: 75, price: 950, tag: '茶香', note: '绿茶、佛手柑与茉莉，清透的茶汤。' },
  { id: 'p-salt-breeze', scentId: 'salt-breeze', brand: 'ISSEY MIYAKE', name: "L'Eau d'Issey 淡香水", conc: 'edt', ml: 50, price: 680, tag: '水生', note: '睡莲、海水与白木，90 年代水生的代表作。' },
  { id: 'p-white-petal', scentId: 'white-petal', brand: 'CHANEL', name: 'N°5 淡香精', conc: 'edp', ml: 50, price: 1550, tag: '醛花', note: '醛、依兰与栀子，白花的经典范式。' },
  { id: 'p-rose-velvet', scentId: 'rose-velvet', brand: 'Frédéric Malle', name: 'Portrait of a Lady', conc: 'edp', ml: 50, price: 2300, tag: '玫瑰广藿', note: '玫瑰、广藿香与焚香，暗色丝绒。' },
  { id: 'p-iris-powder', scentId: 'iris-powder', brand: 'CHANEL', name: 'N°19 Poudre 淡香精', conc: 'edp', ml: 50, price: 1350, tag: '鸢尾粉感', note: '鸢尾根、白麝香与香草，粉质贴肤。' },
  { id: 'p-osmanthus', scentId: 'osmanthus-honey', brand: 'HERMÈS', name: 'Osmanthe Yunnan', conc: 'edt', ml: 50, price: 1600, tag: '桂花茶', note: '桂花、云南茶与杏，Hermessence 的东方茶香。' },
  { id: 'p-amber-night', scentId: 'amber-night', brand: 'GUERLAIN', name: 'Shalimar 淡香精', conc: 'edp', ml: 50, price: 1250, tag: '琥珀东方', note: '佛手柑、香草与鸢尾，1925 年的东方经典。' },
  { id: 'p-incense', scentId: 'incense-smoke', brand: 'COMME des GARÇONS', name: 'Avignon', conc: 'edt', ml: 50, price: 950, tag: '焚香', note: '乳香、没药与木质，教堂般的烟。' },
  { id: 'p-patchouli-rose', scentId: 'patchouli-rose', brand: 'CHANEL', name: 'Coco 淡香精', conc: 'edp', ml: 50, price: 1400, tag: '东方玫瑰', note: '玫瑰、广藿香与香料，80 年代的浓烈。' },
  { id: 'p-leather-musk', scentId: 'leather-musk', brand: 'CHANEL', name: 'Cuir de Russie 淡香精', conc: 'edp', ml: 75, price: 2100, tag: '皮革', note: '皮革、鸢尾与烟草，Les Exclusifs 的俄式皮革。' },
  { id: 'p-cedar-fog', scentId: 'cedar-fog', brand: 'HERMÈS', name: "Terre d'Hermès 淡香水", conc: 'edt', ml: 50, price: 850, tag: '木质柑橘', note: '橙、燧石与雪松，干燥、笔直、有矿物感。' },
  { id: 'p-sandal-milk', scentId: 'sandal-milk', brand: 'Le Labo', name: 'Santal 33', conc: 'edp', ml: 50, price: 1750, tag: '檀香', note: '檀香、雪松与皮革，纽约实验室的木质签名。' },
  { id: 'p-moss-rain', scentId: 'moss-rain', brand: 'HERMÈS', name: 'Un Jardin après la Mousson', conc: 'edt', ml: 50, price: 1050, tag: '雨后木质', note: '雨水、香根草与姜，雨停后的花园。' },
  { id: 'p-ember-wood', scentId: 'ember-wood', brand: 'Maison Margiela', name: 'Replica By the Fireplace', conc: 'edt', ml: 30, price: 850, tag: '烟熏香草', note: '篝火、栗子与香草，壁炉边的甜烟。' },
];

/** 品牌方默认配置：可被 URL 参数 / 品牌配置覆盖 */
export const BRAND = {
  name: '闻见 SCENTSYN',
  short: '闻见',
  accent: '#c8a06a',
  sampleName: '0.5ml 试香小样',
  commission: '按领样转化抽佣 12–18%，或 ¥39,800/年 SaaS',
  catalogUrl: '',
  claimMode: 'demo',
};

/** 香调 → 商品映射 */
export const PRODUCT_BY_SCENT = Object.fromEntries(PRODUCTS.map((p) => [p.scentId, p]));

export const SCENT_BY_ID = Object.fromEntries(SCENTS.map((s) => [s.id, s]));

/** 音阶定义（半音） */
export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
  majorPentatonic: [0, 2, 4, 7, 9],
  minorPentatonic: [0, 3, 5, 7, 10],
};

/** 音色 → 轻音乐配器 */
export const TIMBRES = {
  marimba: { zh: '马林巴', pluck: 0.8, bell: 0.1, pad: 0.35, bass: 0.4 },
  pluck: { zh: '拨弦', pluck: 1.0, bell: 0.05, pad: 0.3, bass: 0.35 },
  bell: { zh: '钟琴', pluck: 0.25, bell: 0.8, pad: 0.45, bass: 0.3 },
  glass: { zh: '玻璃杯', pluck: 0.2, bell: 0.9, pad: 0.55, bass: 0.25 },
  celesta: { zh: '钢片琴', pluck: 0.35, bell: 0.7, pad: 0.5, bass: 0.3 },
  strings: { zh: '弦乐', pluck: 0.15, bell: 0.15, pad: 0.9, bass: 0.45 },
  piano: { zh: '钢琴', pluck: 0.85, bell: 0.15, pad: 0.4, bass: 0.45 },
  oud: { zh: '乌德琴', pluck: 0.9, bell: 0.3, pad: 0.5, bass: 0.5 },
  drone: { zh: '低音持续', pluck: 0.2, bell: 0.2, pad: 0.85, bass: 0.7 },
  bass: { zh: '低音', pluck: 0.4, bell: 0.1, pad: 0.6, bass: 0.8 },
};

/** 图片反推的关键词 → 香型倾向 */
export const IMAGE_TAXONOMY = [
  { id: 'citrus-salt', hue: [160, 200], sat: [0.15, 0.7], val: [0.45, 1], keywords: ['海', '天空', '柠檬', '水'] },
  { id: 'green-stem', hue: [70, 160], sat: [0.2, 0.8], val: [0.15, 0.7], keywords: ['植物', '森林', '草地'] },
  { id: 'salt-breeze', hue: [180, 220], sat: [0.05, 0.45], val: [0.55, 1], keywords: ['白', '雾', '泳池'] },
  { id: 'white-petal', hue: [300, 350], sat: [0.1, 0.5], val: [0.6, 1], keywords: ['花', '婚纱', '晨光'] },
  { id: 'rose-velvet', hue: [330, 355], sat: [0.35, 0.9], val: [0.15, 0.6], keywords: ['玫瑰', '红', '夜'] },
  { id: 'amber-night', hue: [20, 45], sat: [0.4, 1], val: [0.1, 0.55], keywords: ['琥珀', '灯', '夜'] },
  { id: 'cedar-fog', hue: [190, 230], sat: [0.05, 0.35], val: [0.1, 0.5], keywords: ['雪', '杉', '冷'] },
  { id: 'ember-wood', hue: [10, 30], sat: [0.5, 1], val: [0.25, 0.8], keywords: ['火', '烟', '木'] },
];
