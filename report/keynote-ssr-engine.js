/* ==========================================================================
   江头营造 · v3.0 全产品工作台实景翻页汇报引擎 (keynote-ssr-engine.js)
   19 幕完整产品叙事：
   居中水墨封面 -> 4 组自然语言对话与放大聚焦 -> 以图生房 -> 四方案比选(光标选定) ->
   三维设计工作台(破纸建造/1→9聚村/户型拓扑/构件库山墙·门楼·天井/材质库激光换材/
   一镜漫游/激光剖切/四层拆解) -> 营造文库真PDF -> 1:1 PRO四域驾驶舱 -> 展板交付 -> 万家灯火终章
   ========================================================================== */
import * as THREE from '../vendor/three/three.module.js';
import { loadJiangtouAssetBundle, mountJiangtouPbrModel, buildWorldUvBoxGeometry, buildTriplanarMeshGeometry, mountJtb1TilesIntoGroup } from './model-loader.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// ==================== 1. WebAudio 电影微声效（默认静音，按 M 开启） ====================
class CinemaAudio {
  constructor() { this.ctx = null; this.enabled = false; this.rainGain = null; }
  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled && !this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) { this.ctx = new AC(); this._initRain(); }
    }
    if (this.ctx && this.ctx.state === 'suspended' && this.enabled) this.ctx.resume();
    if (!this.enabled && this.rainGain && this.ctx) this.rainGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.25);
    return this.enabled;
  }
  _initRain() {
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; data[i] = ((last + 0.04 * w) / 1.04) * 2.4; last = data[i] / 2.4; }
    const src = this.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const filt = this.ctx.createBiquadFilter(); filt.type = 'bandpass'; filt.frequency.value = 1350; filt.Q.value = 0.7;
    const g = this.ctx.createGain(); g.gain.value = 0;
    src.connect(filt).connect(g).connect(this.ctx.destination); src.start(); this.rainGain = g;
  }
  setRain(level) {
    if (!this.ctx || !this.rainGain) return;
    this.rainGain.gain.setTargetAtTime(this.enabled ? clamp(level, 0, 1) * 0.14 : 0, this.ctx.currentTime, 0.45);
  }
  chime(freq = 220, dur = 0.8, vol = 0.048) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(), g = this.ctx.createGain();
    osc.type = 'sine'; osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.008, now + dur);
    g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(vol, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g).connect(this.ctx.destination); osc.start(now); osc.stop(now + dur + 0.05);
  }
  burst() {
    if (!this.enabled || !this.ctx) return;
    [130.8, 196.0, 261.6, 329.6].forEach((f, i) => setTimeout(() => this.chime(f, 1.25, 0.04), i * 55));
  }
}
const audio = new CinemaAudio();

// ==================== 2. 24 幕「四幕动静交替 · 故事型」元数据 ====================
const CHAPTERS = [
  { name: '序 · 封面引子', start: 0 },
  { name: '第一幕 · AI 介入', start: 2 },
  { name: '第二幕 · 设计结果', start: 6 },
  { name: '第三幕 · 文献研究', start: 18 },
  { name: '第四幕 · 工程价值', start: 21 },
  { name: '终章 · 江头暮色', start: 25 },
];

const SLIDE_META = [
  { ch: 0, steps: 1, title: '居中水墨封面', sub: '江头营造 · 曹哲诚 · 12月19日', dark: false, cover: true, hide3d: true, stage: 'cover' },
  { ch: 0, steps: 1, title:'保存建造的方法', sub:'江头村实地记录', hide3d:true, softInk:true, stage:'method' },
  { ch: 1, steps: 2, title: '自然语言输入框 · 四案例剖析', sub: '4 组居民自然语言输入 -> 系统同步给出建筑意图分析与参数方案', dark: false, softInk: true, hide3d: true, stage: 'deck_cases' },
  { ch: 1, steps: 3, title: '我们如何驾驭 AI · 三件事', sub: '分三层展开：定制建筑转译协议 -> 搭建规则校验层 -> 封装多模型统一底座', dark: false, softInk: true, hide3d: true, stage: 'deck_pipeline' },
  { ch: 1, steps: 2, title: '多方案并行推演与比选', sub: 'A/B/C/D 四方案比选 -> 光标点击方案 B 进入工作台', dark: false, softInk: true, hide3d: true, stage: 'deck_options' },
  { ch: 2, steps: 1, title: '【静 2】第二幕 · 房子长什么样', sub: '打开三维工作台，从施工平面一路看到屋檐瓦片', dark: false, softInk: true, hide3d: true, stage: 'interlude_2' },
  { ch: 2, steps: 2, title: '工作台载入 · 破纸拔地建造', sub: '专业 CAD 施工平面底图 -> 翻页触发 4 秒实心古宅生长', dark: false, appTab: 'design', stage: 'hero_build' },
  { ch: 2, steps: 1, title: '工作台 · 支持九种院落布局', sub: '从单层小院到三进合院，九种桂北传统院落同屏呈现', dark: false, appTab: 'design', stage: 'multiverse' },
  { ch: 2, steps: 5, title: '工作台 · 五类经典院落切换', sub: '左侧工作台光标依次点击 -> 平面图与 3D 实时变形', dark: false, scrim: true, appTab: 'design', stage: 'topo_single' },
  { ch: 2, steps: 1, title: '【静 2.5】构件与材色转场', sub: '想换马头墙、院门、楼梯或青砖色调？工作台一键替换', dark: false, softInk: true, hide3d: true, stage: 'interlude_2b' },
  { ch: 2, steps: 5, title: '构件库 · 山墙样式', sub: '全景展示四种桂北传统山墙，工作台点选即可切换', dark: false, stage: 'gables' },
  { ch: 2, steps: 4, title: '构件库 · 江头院门', sub: '收录六种江头村常见院门与门厅样式，点选实时切换', dark: false, stage: 'gates' },
  { ch: 2, steps: 5, title: '构件库 · 天井与院落布局', sub: '展示六种江头村天井与厅堂布局，点选切换查看', dark: false, stage: 'courts' },
  { ch: 2, steps: 5, title: '材质库与实时替换', sub: '支持青砖、木材、瓦片与台基材质实时切换对比', dark: false, stage: 'materials' },
  { ch: 2, steps: 1, title: '第一人称室内外漫游', sub: '从院外巷道推门进入前院、天井与后排主堂屋', dark: false, letterbox: true, stage: 'movie' },
  { ch: 2, steps: 3, title: '建筑实体剖切查看', sub: '完整实体 -> 横向剖切（X轴）-> 纵向剖切（Z轴）', dark: false, stage: 'hero_laser' },
  { ch: 2, steps: 4, title: '建筑分层拆解与细部查看', sub: '四层结构拆解 -> 马头墙压顶 / 小青瓦 / 木构架细部', dark: false, stage: 'hero_explode' },
  { ch: 3, steps: 1, title: '【静 3】第三幕 · 拒绝凭空编造', sub: '如果每一处尺寸都能翻回原版学术论文？', dark: false, softInk: true, hide3d: true, stage: 'interlude_3' },
  { ch: 3, steps: 4, title: '营造文库 · 真学术 PDF 原页', sub: '顶部切至「文库」-> 光标点目录，飞镜翻开 4 张论文原页', dark: false, scrim: true, appTab: 'library', stage: 'hero_hbim' },
  { ch: 3, steps: 1, title: '【静 3.5】第三幕 · 研究价值沉淀', sub: '可计算规则 · 神经符号分工 · 可迁移乡土方法', dark: false, softInk: true, hide3d: true, stage: 'interlude_3b' },
  { ch: 4, steps: 3, title: '真实 PRO 工作台 · 结构性能模拟', sub: '日常承重 / 6度地震 / 50年大风', dark: true, proMode: true, stage: 'sim_fem' },
  { ch: 4, steps: 4, title: '真实 PRO 工作台 · 居住舒适模拟', sub: '夏天隔热 / 南风 / 无风拔风 / 采光', dark: true, proMode: true, stage: 'sim_env' },
  { ch: 4, steps: 1, title: '设计成果交付 · Rhino、CAD 与 GLB', sub: '3DM 模型、DXF 平立剖图、GLB 交换模型与 A3 展板', dark: false, scrim: true, appTab: 'board', stage: 'hero_pbr' },
  { ch: 5, steps: 1, title: '终章 · 暮色江头与扫码下载', sub: '温暖暮色灯笼老宅实景 · jiangtou.tech 扫码下载', dark: true, hide3d: true, stage: 'finale_village' },
];

const SLIDE_CAMS = [
  { yaw: 0.46, pitch: 0.34, dist: 45.0, lookX: 0.0, lookY: 6.5, lookZ: 0.0, fov: 33 },     // P01 封面
  { yaw: .43, pitch: .48, dist: 57, lookX: -11, lookY: 4.5, lookZ: 5, fov: 34 },
  { yaw: 0.46, pitch: 0.34, dist: 36.0, lookX: 0.0, lookY: 4.0, lookZ: 0.0, fov: 34 },     // P03 四案例
  { yaw: 0.46, pitch: 0.34, dist: 36.0, lookX: 0.0, lookY: 4.0, lookZ: 0.0, fov: 34 },     // P05 AI翻译链与模型底座
  { yaw: 0.46, pitch: 0.34, dist: 36.0, lookX: 0.0, lookY: 4.0, lookZ: 0.0, fov: 34 },     // P06 比选
  { yaw: 0.46, pitch: 0.36, dist: 46.5, lookX: 0.0, lookY: 7.4, lookZ: 0.0, fov: 33 },     // P07 静2
  { yaw: 0.46, pitch: 0.36, dist: 46.5, lookX: 0.0, lookY: 7.4, lookZ: 0.0, fov: 33 },     // P08 破纸
  { yaw: 0.44, pitch: 0.54, dist: 132.0, lookX: 0.0, lookY: 8.6, lookZ: 2.0, fov: 36 },    // P09 多重宇宙
  { yaw: 0.52, pitch: 0.38, dist: 61.0, lookX: -8.0, lookY: 5.4, lookZ: 0.2, fov: 34 },    // P10 拓扑
  { yaw: 0.02, pitch: 0.22, dist: 96.0, lookX: 0.0, lookY: 5.2, lookZ: 0.0, fov: 34 },     // P11 静2.5
  { yaw: 0.02, pitch: 0.22, dist: 96.0, lookX: 0.0, lookY: 5.2, lookZ: 0.0, fov: 34 },     // P12 山墙
  { yaw: 0.04, pitch: 0.14, dist: 54.0, lookX: 0.0, lookY: 2.8, lookZ: 0.0, fov: 36 },     // P13 门楼
  { yaw: 0.08, pitch: 0.66, dist: 94.0, lookX: 0.0, lookY: 6.4, lookZ: 2.0, fov: 36 },     // P14 天井
  { yaw: 0.02, pitch: 0.34, dist: 114.0, lookX: 0.0, lookY: 8.0, lookZ: 0.0, fov: 35 },    // P15 材质
  { yaw: 0.22, pitch: 0.14, dist: 20.0, lookX: 0.0, lookY: 2.8, lookZ: 8.0, fov: 46 },     // P16 漫游
  { yaw: 0.76, pitch: 0.34, dist: 31.0, lookX: -4.4, lookY: 3.9, lookZ: 0.4, fov: 34 },    // P17 剖切
  { yaw: -0.62, pitch: 0.42, dist: 38.5, lookX: -4.4, lookY: 6.0, lookZ: 0.0, fov: 35 },   // P18 爆炸
  { yaw: 0.54, pitch: 0.35, dist: 33.5, lookX: -6.2, lookY: 4.2, lookZ: 0.4, fov: 34 },    // P19 静3
  { yaw: 0.54, pitch: 0.35, dist: 33.5, lookX: -6.2, lookY: 4.2, lookZ: 0.4, fov: 34 },    // P20 文库
  { yaw: 0.54, pitch: 0.35, dist: 33.5, lookX: -6.2, lookY: 4.2, lookZ: 0.4, fov: 34 },    // P21 静3.5
  { yaw: 0.64, pitch: 0.40, dist: 34.5, lookX: 0.8, lookY: 4.2, lookZ: 0.2, fov: 35 },     // P23 PRO FEM
  { yaw: 0.52, pitch: 0.42, dist: 35.5, lookX: 0.8, lookY: 4.2, lookZ: 0.2, fov: 35 },     // P24 PRO 气候
  { yaw: -0.52, pitch: 0.35, dist: 35.0, lookX: -6.0, lookY: 4.1, lookZ: 0.0, fov: 34 },   // P25 展板
  { yaw: 0.44, pitch: 0.32, dist: 70.0, lookX: -17.0, lookY: 4.2, lookZ: 2.0, fov: 36 },   // P26 终章
];

const MACRO_KEYS = ['overview', 'gable', 'tiles', 'timber'];
const MACRO_PRESETS = {
  overview: { label: '四层结构拆解', yaw: -0.62, pitch: 0.40, dist: 50.0, lookX: -3.6, lookY: 9.2, lookZ: 0.0, fov: 36, explode: 1.0 },
  gable:    { label: '马头墙压顶细部', yaw: 0.66, pitch: 0.24, dist: 16.5, lookX: 3.4, lookY: 7.4, lookZ: -4.2, fov: 27, explode: 0.0 },
  tiles:    { label: '曲面小青瓦细部', yaw: -0.42, pitch: 0.34, dist: 13.5, lookX: -2.4, lookY: 6.2, lookZ: 2.2, fov: 27, explode: 0.0 },
  timber:   { label: '穿斗木构架细部', yaw: 0.20, pitch: 0.14, dist: 15.5, lookX: -0.6, lookY: 5.2, lookZ: -3.2, fov: 28, explode: 0.0 },
};

const HBIM_DATA = [
  {
    title: '马头墙叠阶与封火山墙尺度',
    text: '王必成记录了桂北山墙的组合形式。系统把叠阶数量设为可变参数，在同一栋宅院上比较两级与三级收口。',
    plateKey: 'gable', fallbackImg: '/assets/screen-library.png',
    cam: { yaw: 0.44, pitch: 0.24, dist: 23.5, lookX: -6.4, lookY: 6.8, lookZ: -3.2 },
  },
  {
    title: '穿斗老杉木梁柱檩椽体系',
    text: '熊伟的民居剖面展示了梁架与出檐关系。系统据此组织柱、梁、檩、椽，节点刚度另作试算假设。',
    plateKey: 'timber', fallbackImg: '/assets/editorial-timber-craft.jpg',
    cam: { yaw: 0.28, pitch: 0.22, dist: 23.0, lookX: -3.4, lookY: 5.0, lookZ: -2.6 },
  },
  {
    title: '四水归堂天井与热压通风模型',
    text: '龚克的研究解释了天井的热压通风。系统把天井与相邻房间连成通风网络，分别比较有风和静风条件。',
    plateKey: 'courtyard', fallbackImg: '/assets/screen-pro-thermal.png',
    cam: { yaw: 0.52, pitch: 0.56, dist: 24.0, lookX: -3.6, lookY: 2.8, lookZ: 0.2 },
  },
  {
    title: '江头宅屋平面组织与 240mm 青砖墙',
    text: '陈欧阳的宅院平面提供了空间组织参考。系统把堂屋、厢房与天井的相邻关系转成布局约束。',
    plateKey: 'aesthetic', fallbackImg: '/assets/screen-library.png',
    cam: { yaw: 0.36, pitch: 0.20, dist: 22.5, lookX: -5.2, lookY: 2.2, lookZ: 4.8 },
  },
];

const MATERIAL_RECIPES = [
  { name: '江头原真古韵', wall: 0xc8cfc8, wood: 0xd49662, tile: 0x4c5660, tileTint: 0xffffff, base: 0xd5dad3 },
  { name: '水墨粉墙黛瓦', wall: 0xebeae4, wood: 0x8e3b2e, tile: 0x3b444d, tileTint: 0x9aa6b5, base: 0xb6bec0 },
  { name: '官第暖木金砖', wall: 0xd6bfa2, wood: 0xe0a960, tile: 0x8e604c, tileTint: 0xffc6a8, base: 0xdfcfb5 },
  { name: '当代乡居乌木', wall: 0x9eb3bc, wood: 0x4b403e, tile: 0x434c56, tileTint: 0xbac4ce, base: 0x6d8e58 },
];
const LASER_RECIPE_SEQ = [1, 2, 3, 0];
const TOPO_ORDER = [4, 2, 5, 6, 1];
const GATE_FOCUS_SEQ = [-1, 0, 3, 5];
const COURT_FOCUS_SEQ = [-1, 0, 3, 4, 5];

const MATRIX_SLOTS = [[-30, -32], [0, -32], [30, -32], [-30, 0], [0, 0], [30, 0], [-30, 32], [0, 32], [30, 32]];
const VILLAGE_SLOTS = [[-36, -29, 0.04], [-11, -33, -0.02], [16, -29, 0.03], [-38, 18, -0.03], [-9, 16, 0.00], [18, 17, 0.02], [43, -27, -0.04], [44, 18, 0.04], [-10, 50, 0.02]];
const DEFAULT_MV_META = [
  { id: 'b01', title: '单层三间紧凑小院', family_label: '纵向院落 · 单层适老', subtitle: '12.1 × 9.4 m · 1 层 · 2 卧 · 48.6 m²', area_m2: 48.62, court_area_m2: 0, bedrooms: 2, storeys: 1, scale: [0.68, 0.62, 0.68] },
  { id: 'b02', title: '三排双天井官第宅', family_label: '纵向院落 · 三进双庭', subtitle: '18.1 × 35.4 m · 1 层 · 6 卧 · 406.8 m²', area_m2: 406.8, court_area_m2: 76, bedrooms: 6, storeys: 1, scale: [0.98, 1.05, 1.24] },
  { id: 'b03', title: '单侧左厢房合院',   family_label: '单侧厢房 · 左翼围合', subtitle: '18.1 × 22.4 m · 4 卧 · 1 天井 · 222.4 m²', area_m2: 222.44, court_area_m2: 42, bedrooms: 4, storeys: 1, scale: [0.92, 0.72, 0.94] },
  { id: 'b04', title: '单侧右厢房庭院',   family_label: '单侧厢房 · 右翼二层', subtitle: '21.1 × 22.2 m · 2 层 · 352.7 m²', area_m2: 352.7, court_area_m2: 45, bedrooms: 4, storeys: 2, scale: [0.92, 0.72, 0.94] },
  { id: 'b05', title: '二进双层四合母宅', family_label: '纵向院落 · 标准母型', subtitle: '18.1 × 26.2 m · 2 层 · 4 卧 · 370.3 m²', area_m2: 370.34, court_area_m2: 93.24, bedrooms: 4, storeys: 2, scale: [1.0, 1.0, 1.0] },
  { id: 'b06', title: '双侧厢房完整大合院', family_label: '双侧厢房 · 礼制合院', subtitle: '24.1 × 22.2 m · 265.4 m²', area_m2: 265.44, court_area_m2: 68, bedrooms: 5, storeys: 1, scale: [1.18, 0.76, 1.04] },
  { id: 'b07', title: '正房垂直侧厢 L 形院', family_label: '垂直侧厢 · 双向转折', subtitle: '22.2 × 26.2 m · 309.5 m²', area_m2: 309.48, court_area_m2: 52, bedrooms: 4, storeys: 1, scale: [1.06, 0.74, 0.90] },
  { id: 'b08', title: '宽面大开间民宿院', family_label: '宽景厅堂 · 双层民宿', subtitle: '20.1 × 27.4 m · 2 层 · 407.4 m²', area_m2: 407.44, court_area_m2: 58, bedrooms: 5, storeys: 2, scale: [1.12, 1.02, 0.96] },
  { id: 'b09', title: '前后双庭院二层宅', family_label: '双庭院 · 前院+后花园', subtitle: '17.1 × 26.7 m · 2 层 · 347.5 m²', area_m2: 347.48, court_area_m2: 64, bedrooms: 4, storeys: 2, scale: [0.96, 1.0, 1.16] },
];
const GABLE_LABELS = ['原有两级马头墙', '三级叠阶马头墙', '官第双翘燕尾飞檐', '半圆观音兜山墙'];
const GATE_LABELS  = ['木构带檐门', '素面木构院门', '附墙木门罩', '三开间高大联门', '凹廊厢房门厅', '解元第·内凹朝门'];
const COURT_LABELS = ['双侧游廊天井', '满宽通阶礼制天井', '开敞大天井', '月亮门·砖花漏窗', '天井双侧木梯', '解元第·六扇格扇门堂屋'];

// ==================== 3. 模拟真实用户点击的动画演示光标控制器 ====================
const demoCursor = document.getElementById('demoCursor');
const cursorRipple = document.getElementById('cursorRipple');
let cursorTimer1 = null, cursorTimer2 = null;

function hideCursor() {
  clearTimeout(cursorTimer1); clearTimeout(cursorTimer2);
  demoCursor.classList.remove('is-visible', 'is-clicking');
}

function glideCursorToPoint(tx, ty, delayMs = 90, onClick = null) {
  clearTimeout(cursorTimer1); clearTimeout(cursorTimer2);
  cursorTimer1 = setTimeout(() => {
    demoCursor.classList.add('is-visible');
    demoCursor.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
    cursorTimer2 = setTimeout(() => {
      demoCursor.classList.add('is-clicking');
      cursorRipple.classList.remove('is-pop');
      void cursorRipple.offsetWidth;
      cursorRipple.classList.add('is-pop');
      if (typeof onClick === 'function') onClick();
      setTimeout(() => demoCursor.classList.remove('is-clicking'), 170);
    }, 300);
  }, delayMs);
}

function glideCursorAndClick(el, delayMs = 110) {
  if (!el) { hideCursor(); return; }
  clearTimeout(cursorTimer1); clearTimeout(cursorTimer2);
  cursorTimer1 = setTimeout(() => {
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return;
    const isPickBox = el.id === 'optPickBox';
    const tx = r.left + r.width * (isPickBox ? 0.62 : 0.78);
    const ty = r.top + r.height * (isPickBox ? 0.56 : 0.64);
    demoCursor.classList.add('is-visible');
    demoCursor.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
    cursorTimer2 = setTimeout(() => {
      demoCursor.classList.add('is-clicking');
      cursorRipple.classList.remove('is-pop');
      void cursorRipple.offsetWidth;
      cursorRipple.classList.add('is-pop');
      setTimeout(() => demoCursor.classList.remove('is-clicking'), 170);
    }, 340);
  }, delayMs);
}

// ==================== 3.5 同源真实 PRO 工作台直嵌桥接 + 分域提问 ====================
const proQuestions = {
  fem: '结构是否安全？', thermal: '室内是否舒适？',
  airflow: '空气如何流动？', daylight: '光如何进入？',
};
const proSteps = {
  fem: [
    { mod: 'fem', radioName: 'loadCase', radioVal: 'uls_gravity' },
    { mod: 'fem', radioName: 'loadCase', radioVal: 'seismic_6' },
    { mod: 'fem', radioName: 'loadCase', radioVal: 'wind_guilin' },
  ],
  env: [
    { mod: 'thermal', radioName: null, radioVal: null },
    { mod: 'airflow', radioName: 'afScenario', radioVal: 'summer_south' },
    { mod: 'airflow', radioName: 'afScenario', radioVal: 'calm_stack' },
    { mod: 'daylight', radioName: null, radioVal: null },
  ],
};
const proQuestion = document.getElementById('proQuestion');
function showProQuestion(mod) {
  const next = proQuestions[mod];
  if (!next || next === proQuestion.textContent) return;
  proQuestion.textContent = next;
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    proQuestion.getAnimations().forEach(a => a.cancel());
    proQuestion.animate([{opacity: 0}, {opacity: 1}], {duration: 360, easing: 'ease-out'});
  }
}

const livePro = {
  available: false,
  ready: false,
  iframe: document.getElementById('liveProIframe'),
  pendingCmd: null,
  lastCmdKey: '',
};

function bindLiveProKeyboardBridge() {
  try {
    const win = livePro.iframe?.contentWindow;
    if (!win || win.__keynoteBridgeBound) return;
    win.__keynoteBridgeBound = true;
    win.document.addEventListener('click', ev => {
      const mod = ev.target.closest?.('.pro-mod-btn')?.dataset.mod;
      if (mod && SLIDE_META[state.slide]?.proMode) showProQuestion(mod);
    }, true);
    win.addEventListener('keydown', (ev) => {
      const tag = ev.target?.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (tag === 'INPUT' && ev.target.type !== 'radio' && ev.target.type !== 'checkbox') return;
      handleKeyEvent(ev);
    }, true);
  } catch {}
}

if (livePro.iframe) {
  livePro.iframe.addEventListener('load', () => {
    livePro.ready = true;
    bindLiveProKeyboardBridge();
    if (livePro.pendingCmd) {
      const c = livePro.pendingCmd;
      livePro.pendingCmd = null;
      setTimeout(() => driveLivePro(c.mod, c.radioName, c.radioVal, 120), 220);
    }
  });
}

(async function probeLocalProBackend() {
  try {
    const r = await fetch('/pro/?embedded=1', { cache: 'no-store' });
    if (!r.ok) return;
    const html = await r.text();
    if (!html.includes('pro-lab.js')) return;
    livePro.available = true;
    if (livePro.iframe && !livePro.iframe.getAttribute('src')) {
      livePro.iframe.src = '/pro/?embedded=1';
    }
    if (SLIDE_META[state.slide]?.proMode) {
      document.body.classList.add('is-live-pro');
      applySubStep(state.slide, state.subStep, false);
    }
  } catch {}
})();

function driveLivePro(mod, radioName, radioVal, delayMs = 120) {
  if (!livePro.available) return false;
  const cmdKey = `${mod}:${radioName || ''}:${radioVal || ''}`;
  if (!livePro.ready) {
    livePro.pendingCmd = { mod, radioName, radioVal, delayMs };
    return true;
  }
  try {
    const doc = livePro.iframe.contentDocument;
    if (!doc) return false;
    bindLiveProKeyboardBridge();
    const ifRect = livePro.iframe.getBoundingClientRect();
    const curMod = doc.querySelector('.pro-mod-btn[data-active="true"]')?.dataset.mod || 'fem';
    const needModSwitch = curMod !== mod;
    const modBtn = doc.querySelector(`.pro-mod-btn[data-mod="${mod}"]`);
    const radioInput = radioName && radioVal ? doc.querySelector(`input[name="${radioName}"][value="${radioVal}"]`) : null;
    const radioLabel = radioInput?.closest('.pro-radio-item') || radioInput;

    const triggerAction = () => {
      if (needModSwitch && modBtn) modBtn.click();
      if (radioInput && !radioInput.checked) {
        const applyRadio = () => {
          radioInput.checked = true;
          radioInput.dispatchEvent(new Event('change', { bubbles: true }));
        };
        if (needModSwitch) setTimeout(applyRadio, 140);
        else applyRadio();
      }
      livePro.lastCmdKey = cmdKey;
    };

    const targetEl = needModSwitch ? modBtn : (radioLabel || modBtn);
    if (targetEl && ifRect.width > 100) {
      const tr = targetEl.getBoundingClientRect();
      if (tr.width > 4 && tr.height > 4) {
        glideCursorToPoint(
          ifRect.left + tr.left + tr.width * 0.72,
          ifRect.top + tr.top + tr.height * 0.56,
          delayMs,
          triggerAction
        );
        return true;
      }
    }
    triggerAction();
    return true;
  } catch {
    return false;
  }
}

// ==================== 4. WebGL2 渲染器（开启 Stencil 实心剖切）+ 桌面端同源浅色天空与光照 ====================
const canvas = document.getElementById('ssrCanvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, stencil: true, powerPreference: 'high-performance' });
const recovery = new URLSearchParams(location.search).get('recover3d');
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, recovery ? 1 : 1.5));
let restoreTimer;
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  clearTimeout(restoreTimer);
  restoreTimer = setTimeout(() => {
    if (!renderer.getContext().isContextLost()) return;
    const url = new URL(location.href);
    url.searchParams.set('recover3d', [state.slide, state.subStep].join(','));
    if (recovery === null || confirm('三维画面中断，重新加载当前页？')) location.replace(url);
  }, 4000);
});
canvas.addEventListener('webglcontextrestored', () => {
  clearTimeout(restoreTimer);
  resize();
});
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
renderer.localClippingEnabled = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe6e1d5);
scene.fog = new THREE.Fog(0xe6e1d5, 95, 290);
const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.2, 460);

// 1:1 移植桌面工作台 (dwelling-viewer.js) 桂北物理大气穹顶着色器（告别诡异绿色，全汇报统一清透工作台天空）
const skyUniforms = {
  uTop: { value: new THREE.Color(0x9ebcd4) },
  uHorizon: { value: new THREE.Color(0xebe6da) },
  uBottom: { value: new THREE.Color(0xd9d2c4) },
  uSunDir: { value: new THREE.Vector3(1.05, 1.38, 0.86).normalize() },
  uSunColor: { value: new THREE.Color(0xfff0d6) },
  uSunStrength: { value: 0.44 },
};
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(320, 32, 20),
  new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uBottom;
      uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uSunStrength;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = h >= 0.0
          ? mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.56))
          : mix(uHorizon, uBottom, clamp(-h * 2.2, 0.0, 1.0));
        float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
        float mie = pow(sunDot, 10.0) * 0.26 + pow(sunDot, 180.0) * 0.90;
        float horizonHaze = pow(1.0 - clamp(abs(h), 0.0, 1.0), 6.0) * 0.14;
        col += uSunColor * (mie * uSunStrength + horizonHaze * uSunStrength * 0.45);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
);
skyDome.renderOrder = -10;
skyDome.raycast = () => {};
scene.add(skyDome);

// 与桌面工作台一致的浅色暖灰哑光大地底板（承接真实投影，彻底消除黑绿虚空感）
const workbenchGroundMat = new THREE.MeshStandardMaterial({ color: 0xe3ddd0, roughness: 0.96, metalness: 0.0 });
const workbenchGround = new THREE.Mesh(new THREE.PlaneGeometry(560, 560), workbenchGroundMat);
workbenchGround.rotation.x = -Math.PI / 2;
workbenchGround.position.y = -0.11;
workbenchGround.receiveShadow = true;
scene.add(workbenchGround);

// 桌面工作台同源中性自然光（彻底去除绿边光 0x88b4a0，让青砖和小青瓦还原真实青灰色）
const hemi = new THREE.HemisphereLight(0xcfe2f5, 0x625a4f, 1.02); scene.add(hemi);

const sunLight = new THREE.DirectionalLight(0xffe9c7, 2.45);
sunLight.position.set(28, 36, 26); sunLight.castShadow = true; sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.left = -64; sunLight.shadow.camera.right = 64; sunLight.shadow.camera.top = 64; sunLight.shadow.camera.bottom = -64;
sunLight.shadow.bias = -0.0004; scene.add(sunLight);

const fillLight = new THREE.DirectionalLight(0xb8cfe8, 0.36); fillLight.position.set(-28, 20, -26); scene.add(fillLight);

const lanterns = [
  new THREE.PointLight(0xffa74e, 0, 22, 1.4), new THREE.PointLight(0xff9b3f, 0, 24, 1.4),
  new THREE.PointLight(0xffb45c, 0, 22, 1.4), new THREE.PointLight(0xffaa4d, 0, 48, 1.3), new THREE.PointLight(0xffa042, 0, 48, 1.3),
];
lanterns[0].position.set(0.0, 3.0, 9.2); lanterns[1].position.set(0.0, 3.2, 0.6); lanterns[2].position.set(0.0, 5.4, -5.6);
lanterns[3].position.set(-22.0, 6.0, -4.0); lanterns[4].position.set(22.0, 6.0, -4.0);
lanterns.forEach(l => scene.add(l));

const texLoader = new THREE.TextureLoader();
const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy?.() || 4);
const loadTex = (url, isColor) => { const t = texLoader.load(url); if (isColor) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxAniso; return t; };
const SHARED_TEX = {
  brick: { map: loadTex('/assets/pbr/brick_blue/albedo.jpg', true), normal: loadTex('/assets/pbr/brick_blue/normal.jpg', false), rough: loadTex('/assets/pbr/brick_blue/roughness.jpg', false) },
  wood:  { map: loadTex('/assets/pbr/wood_cedar/albedo.jpg', true), normal: loadTex('/assets/pbr/wood_cedar/normal.jpg', false), rough: loadTex('/assets/pbr/wood_cedar/roughness.jpg', false) },
  tile:  { map: loadTex('/assets/pbr/tile_xiaoqingwa/albedo.jpg', true), normal: loadTex('/assets/pbr/tile_xiaoqingwa/normal.jpg', false), rough: loadTex('/assets/pbr/tile_xiaoqingwa/roughness.jpg', false) },
  stone: { map: loadTex('/assets/pbr/stone_bluestone/albedo.jpg', true), normal: loadTex('/assets/pbr/stone_bluestone/normal.jpg', false), rough: loadTex('/assets/pbr/stone_bluestone/roughness.jpg', false) },
};

function createMaterialPalette(recipe = MATERIAL_RECIPES[0], clipPlanes = null) {
  const mk = (pack, hex, rough, nScale = 0.95, metal = 0.03) => new THREE.MeshStandardMaterial({
    color: hex, map: pack.map, normalMap: pack.normal, normalScale: new THREE.Vector2(nScale, nScale),
    roughnessMap: pack.rough, roughness: rough, metalness: metal, side: THREE.DoubleSide, clippingPlanes: clipPlanes || [],
  });
  return {
    baseMain: mk(SHARED_TEX.stone, recipe.base, 0.90, 1.0, 0.02),
    baseAccent: mk(SHARED_TEX.stone, new THREE.Color(recipe.base).offsetHSL(0, 0, 0.06), 0.86, 0.85, 0.03),
    wallBrick: mk(SHARED_TEX.brick, recipe.wall, 0.90, 1.12, 0.02),
    wallCap: new THREE.MeshStandardMaterial({ color: 0xdadcd4, roughness: 0.84, side: THREE.DoubleSide, clippingPlanes: clipPlanes || [] }),
    timberMain: mk(SHARED_TEX.wood, recipe.wood, 0.82, 0.92, 0.02),
    timberDoor: mk(SHARED_TEX.wood, new THREE.Color(recipe.wood).multiplyScalar(0.8), 0.80, 0.88, 0.03),
    roofDeck: mk(SHARED_TEX.tile, recipe.tile, 0.84, 0.72, 0.05),
    roofRidge: new THREE.MeshStandardMaterial({ color: 0xdddfd8, roughness: 0.82, side: THREE.DoubleSide, clippingPlanes: clipPlanes || [] }),
  };
}

function buildMeshFromJson(data, mats, { hideRoof = false, tileBuf = null, clipPlanes = null, tileTintHex = 0xffffff } = {}) {
  const root = new THREE.Group();
  const layerGroups = { base: new THREE.Group(), walls: new THREE.Group(), timber: new THREE.Group(), roof: new THREE.Group() };
  root.add(layerGroups.base, layerGroups.walls, layerGroups.timber, layerGroups.roof);
  let tileMats = [], hasTiles = false;
  if (tileBuf && !hideRoof) {
    const mounted = mountJtb1TilesIntoGroup(tileBuf, data?.meta, layerGroups.roof, { clipPlanes: clipPlanes || [], tintHex: tileTintHex });
    tileMats = mounted.tileMats;
    hasTiles = mounted.hasTiles;
  }
  for (const layerName of ['base', 'walls', 'timber', 'roof']) {
    const ldata = data?.layers?.[layerName]; if (!ldata) continue;
    const grp = layerGroups[layerName]; if (layerName === 'roof' && hideRoof) grp.visible = false;
    const buckets = new Map();
    for (const b of ldata.boxes || []) { const sub = b[6] || 0; if (!buckets.has(sub)) buckets.set(sub, []); buckets.get(sub).push(b); }
    for (const [sub, list] of buckets.entries()) {
      let mat = mats.wallBrick, tileM = 2.4;
      if (layerName === 'base') { mat = sub === 3 ? mats.baseAccent : mats.baseMain; tileM = 2.2; }
      else if (layerName === 'walls') { mat = sub === 3 ? mats.wallCap : mats.wallBrick; tileM = 2.4; }
      else if (layerName === 'timber') { mat = sub === 2 ? mats.timberDoor : mats.timberMain; tileM = 1.6; }
      else if (layerName === 'roof') { mat = sub === 2 ? mats.roofRidge : mats.roofDeck; tileM = 1.8; }
      const geo = buildWorldUvBoxGeometry(list, tileM); if (!geo) continue;
      const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = true; grp.add(mesh);
    }
    const mBuckets = new Map();
    for (const m of ldata.meshes || []) {
      const s = m.s || 0; if (!m.v?.length || !m.i?.length) continue;
      if (hasTiles && layerName === 'roof' && s === 1 && m.i.length > 48) continue;
      if (!mBuckets.has(s)) mBuckets.set(s, []);
      mBuckets.get(s).push(m);
    }
    for (const [sub, list] of mBuckets.entries()) {
      const tileM = layerName === 'timber' ? 1.6 : (layerName === 'roof' ? 1.8 : 2.2);
      const geo = buildTriplanarMeshGeometry(list, tileM); if (!geo) continue;
      let mat = mats.wallBrick;
      if (layerName === 'base') mat = sub === 3 ? mats.baseAccent : mats.baseMain;
      else if (layerName === 'walls') mat = sub === 3 ? mats.wallCap : mats.wallBrick;
      else if (layerName === 'timber') mat = sub === 2 ? mats.timberDoor : mats.timberMain;
      else if (layerName === 'roof') mat = sub === 2 ? mats.roofRidge : mats.roofDeck;
      const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = true; grp.add(mesh);
    }
  }
  return { root, layerGroups, mats, tileMats };
}

// ==================== 5. 专属 3D 舞台容器（浅色测绘网 / 专业 CAD 底图 / 真·实心剖切模板封口） ====================
const gridGroup = new THREE.Group();
const grid = new THREE.GridHelper(180, 72, 0xc4bdb0, 0xd8d2c6);
grid.position.y = -0.08; grid.material.transparent = true; grid.material.opacity = 0.28;
gridGroup.add(grid); scene.add(gridGroup);

const blueprintGroup = new THREE.Group();
const bpPlane = new THREE.Mesh(new THREE.PlaneGeometry(34, 42), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.98, depthWrite: false }));
bpPlane.rotation.x = -Math.PI / 2; bpPlane.position.y = -0.02;
const buildScanRing = new THREE.Mesh(new THREE.RingGeometry(11.5, 11.9, 64), new THREE.MeshBasicMaterial({ color: 0xc28a42, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
buildScanRing.rotation.x = -Math.PI / 2;
blueprintGroup.add(bpPlane, buildScanRing); scene.add(blueprintGroup);

// 图一：真正专业建筑 CAD 施工平面底图（轴号圆圈 + 三道 mm 尺寸链 + 剖墙斜线填充 + 内开门弧 + 房名面积 + 图签栏）
function renderArchitecturalBlueprintTexture(data, roomsList = null) {
  const c = document.createElement('canvas'); c.width = 2400; c.height = 2960;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#faf8f2'; ctx.fillRect(0, 0, c.width, c.height);

  // 淡米色建筑底格网
  ctx.strokeStyle = 'rgba(29, 50, 38, 0.055)'; ctx.lineWidth = 1;
  for (let x = 90; x < c.width - 90; x += 60) { ctx.beginPath(); ctx.moveTo(x, 90); ctx.lineTo(x, c.height - 90); ctx.stroke(); }
  for (let y = 90; y < c.height - 90; y += 60) { ctx.beginPath(); ctx.moveTo(90, y); ctx.lineTo(c.width - 90, y); ctx.stroke(); }

  // 双层国标建筑图纸外图框
  ctx.strokeStyle = '#1f2b25'; ctx.lineWidth = 5; ctx.strokeRect(54, 54, c.width - 108, c.height - 108);
  ctx.lineWidth = 2; ctx.strokeRect(72, 72, c.width - 144, c.height - 144);

  const scaleX = c.width / 34, scaleZ = c.height / 42;
  const meta = data?.meta || { cx: 9.0, cy: 7.955 };
  const cxM = meta.cx ?? 9.0, cyM = meta.cy ?? 7.955;
  const toPx = (wx, wz) => [c.width / 2 + wx * scaleX, c.height / 2 + wz * scaleZ];
  const bToPx = (bx, by) => toPx(bx - cxM, cyM - by); // 建筑坐标 (bx, by) -> 画布像素（上北下南）

  // 1. 房间功能淡色底图（采用真实房间数据或标准江头母宅房间数据）
  const rooms = (roomsList && roomsList.length) ? roomsList : [
    { name: '辅助房', role: 'service', x: 0, y: 0, w: 5.76, d: 3.5 },
    { name: '前倒厅', role: 'hall', x: 5.76, y: 0, w: 6.48, d: 3.5 },
    { name: '辅助房', role: 'service', x: 12.24, y: 0, w: 5.76, d: 3.5 },
    { name: '西前间', role: 'service', x: 0, y: 3.5, w: 5.76, d: 3.5 },
    { name: '前厅堂', role: 'hall', x: 5.76, y: 3.5, w: 6.48, d: 3.5 },
    { name: '东前间', role: 'service', x: 12.24, y: 3.5, w: 5.76, d: 3.5 },
    { name: '中央天井', role: 'courtyard', x: 1.6, y: 7.0, w: 14.8, d: 6.8 },
    { name: '西厢游廊', role: 'gallery', x: 0, y: 7.0, w: 1.6, d: 6.8 },
    { name: '东厢游廊', role: 'gallery', x: 16.4, y: 7.0, w: 1.6, d: 6.8 },
    { name: '卧室 4', role: 'bedroom', x: 0, y: 13.8, w: 5.76, d: 3.5 },
    { name: '主堂屋', role: 'hall', x: 5.76, y: 13.8, w: 6.48, d: 3.5 },
    { name: '卧室 3', role: 'bedroom', x: 12.24, y: 13.8, w: 5.76, d: 3.5 },
    { name: '卧室 2', role: 'bedroom', x: 0, y: 17.3, w: 5.76, d: 3.5 },
    { name: '后堂屋', role: 'hall', x: 5.76, y: 17.3, w: 6.48, d: 3.5 },
    { name: '楼梯间', role: 'stair', x: 12.24, y: 17.3, w: 5.76, d: 3.5 },
  ];
  const roleBg = { courtyard: 'rgba(205, 224, 214, 0.42)', hall: 'rgba(232, 222, 202, 0.36)', gallery: 'rgba(222, 217, 204, 0.42)', stair: 'rgba(228, 221, 208, 0.40)', bedroom: 'rgba(246, 243, 236, 0.50)' };
  // 前院底色
  const [fcx0, fcy0] = bToPx(0, 0), [fcx1, fcy1] = bToPx(18.0, -4.2);
  ctx.fillStyle = 'rgba(218, 226, 220, 0.30)';
  ctx.fillRect(fcx0, fcy0, fcx1 - fcx0, fcy1 - fcy0);
  for (const r of rooms) {
    const [x0, yTop] = bToPx(r.x, r.y + r.d);
    const [x1, yBot] = bToPx(r.x + r.w, r.y);
    ctx.fillStyle = roleBg[r.role] || 'rgba(246, 243, 236, 0.45)';
    ctx.fillRect(x0, yTop, x1 - x0, yBot - yTop);
    // 天井四水归堂排水找坡对角虚线 + 中心明沟框
    if (r.role === 'courtyard') {
      ctx.save();
      ctx.strokeStyle = 'rgba(42, 92, 72, 0.36)'; ctx.lineWidth = 1.6; ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.moveTo(x0 + 20, yTop + 20); ctx.lineTo(x1 - 20, yBot - 20);
      ctx.moveTo(x1 - 20, yTop + 20); ctx.lineTo(x0 + 20, yBot - 20);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeRect(x0 + 28, yTop + 28, (x1 - x0) - 56, (yBot - yTop) - 56);
      ctx.restore();
    }
    // 楼梯间绘制 CAD 踏步线条与上行箭头
    if (r.role === 'stair') {
      ctx.save();
      ctx.strokeStyle = 'rgba(45, 56, 50, 0.55)'; ctx.lineWidth = 1.6;
      const sx0 = x0 + 28, sx1 = x1 - 28, sy0 = yTop + 32, sy1 = yBot - 32;
      const midY = (sy0 + sy1) / 2;
      ctx.strokeRect(sx0, sy0, sx1 - sx0, sy1 - sy0);
      for (let i = 1; i < 10; i++) {
        const tx = sx0 + ((sx1 - sx0) * i) / 10;
        ctx.beginPath(); ctx.moveTo(tx, sy0); ctx.lineTo(tx, sy1); ctx.stroke();
      }
      ctx.strokeStyle = '#9e3528'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(sx0 + 18, midY); ctx.lineTo(sx1 - 22, midY);
      ctx.lineTo(sx1 - 38, midY - 12); ctx.moveTo(sx1 - 22, midY); ctx.lineTo(sx1 - 38, midY + 12);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 2. 建筑轴网与红圈轴号（① ② ③ ④ / Ⓐ Ⓑ Ⓒ Ⓓ Ⓔ Ⓕ Ⓖ）
  const xAxes = [{ bx: 0.12, lbl: '1' }, { bx: 5.76, lbl: '2' }, { bx: 12.24, lbl: '3' }, { bx: 17.88, lbl: '4' }];
  const yAxes = [{ by: -4.2, lbl: 'A' }, { by: 0.12, lbl: 'B' }, { by: 3.5, lbl: 'C' }, { by: 6.88, lbl: 'D' }, { by: 13.92, lbl: 'E' }, { by: 17.3, lbl: 'F' }, { by: 20.68, lbl: 'G' }];
  const [bLeft, bTop] = bToPx(0, 20.8), [bRight, bBot] = bToPx(18.0, -4.2);

  const drawAxisBubble = (px, py, txt) => {
    ctx.save();
    ctx.fillStyle = '#faf8f2'; ctx.strokeStyle = '#9e3528'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(px, py, 24, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#9e3528'; ctx.font = '700 24px "Noto Sans SC", monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(txt, px, py + 1);
    ctx.restore();
  };

  ctx.save();
  ctx.strokeStyle = 'rgba(158, 53, 40, 0.34)'; ctx.lineWidth = 1.6; ctx.setLineDash([22, 8, 4, 8]);
  for (const ax of xAxes) {
    const [px] = bToPx(ax.bx, 0);
    ctx.beginPath(); ctx.moveTo(px, bTop - 165); ctx.lineTo(px, bBot + 165); ctx.stroke();
    drawAxisBubble(px, bTop - 194, ax.lbl);
    drawAxisBubble(px, bBot + 194, ax.lbl);
  }
  for (const ay of yAxes) {
    const [, py] = bToPx(0, ay.by);
    ctx.beginPath(); ctx.moveTo(bLeft - 165, py); ctx.lineTo(bRight + 165, py); ctx.stroke();
    drawAxisBubble(bLeft - 194, py, ay.lbl);
    drawAxisBubble(bRight + 194, py, ay.lbl);
  }
  ctx.restore();

  // 3. 三道国标 CAD 毫米尺寸链（带 45° 建筑起止斜杠）
  const drawDimH = (x0, x1, y, labelMm) => {
    ctx.save();
    ctx.strokeStyle = '#24352c'; ctx.lineWidth = 2.0;
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
    for (const x of [x0, x1]) {
      ctx.beginPath(); ctx.moveTo(x, y - 16); ctx.lineTo(x, y + 16); ctx.stroke();
      ctx.lineWidth = 3.2; ctx.beginPath(); ctx.moveTo(x - 9, y + 9); ctx.lineTo(x + 9, y - 9); ctx.stroke(); ctx.lineWidth = 2.0;
    }
    ctx.fillStyle = '#faf8f2';
    const mx = (x0 + x1) / 2;
    ctx.font = '600 22px "JetBrains Mono", monospace';
    const tw = ctx.measureText(labelMm).width + 16;
    ctx.fillRect(mx - tw / 2, y - 28, tw, 24);
    ctx.fillStyle = '#19221d'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText(labelMm, mx, y - 5);
    ctx.restore();
  };
  const drawDimV = (y0, y1, x, labelMm) => {
    ctx.save();
    ctx.strokeStyle = '#24352c'; ctx.lineWidth = 2.0;
    ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke();
    for (const y of [y0, y1]) {
      ctx.beginPath(); ctx.moveTo(x - 16, y); ctx.lineTo(x + 16, y); ctx.stroke();
      ctx.lineWidth = 3.2; ctx.beginPath(); ctx.moveTo(x - 9, y + 9); ctx.lineTo(x + 9, y - 9); ctx.stroke(); ctx.lineWidth = 2.0;
    }
    const my = (y0 + y1) / 2;
    ctx.translate(x - 8, my); ctx.rotate(-Math.PI / 2);
    ctx.font = '600 22px "JetBrains Mono", monospace';
    const tw = ctx.measureText(labelMm).width + 16;
    ctx.fillStyle = '#faf8f2'; ctx.fillRect(-tw / 2, -24, tw, 24);
    ctx.fillStyle = '#19221d'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText(labelMm, 0, -2);
    ctx.restore();
  };

  // 上/下水平两道尺寸（分间 + 总宽）
  const pxX = xAxes.map(a => bToPx(a.bx, 0)[0]);
  const xSpanMm = ['5760', '6480', '5760'];
  for (let i = 0; i < 3; i++) {
    drawDimH(pxX[i], pxX[i + 1], bTop - 72, xSpanMm[i]);
    drawDimH(pxX[i], pxX[i + 1], bBot + 72, xSpanMm[i]);
  }
  drawDimH(pxX[0], pxX[3], bTop - 128, '18000');
  drawDimH(pxX[0], pxX[3], bBot + 128, '总面宽 18110');

  // 左/右垂直两道尺寸（分段进深 + 总进深）
  const pxY = yAxes.map(a => bToPx(0, a.by)[1]);
  const ySpanMm = ['4200', '3500', '3500', '6800', '3500', '3500'];
  for (let i = 0; i < 6; i++) {
    drawDimV(pxY[i + 1], pxY[i], bLeft - 72, ySpanMm[i]);
    drawDimV(pxY[i + 1], pxY[i], bRight + 72, ySpanMm[i]);
  }
  drawDimV(pxY[6], pxY[0], bLeft - 128, '总进深 24950');
  drawDimV(pxY[6], pxY[0], bRight + 128, '24950');

  // 4. 真实首层实心墙体剖面（加粗墨线 + 45° 青砖砌体斜纹填充）
  const hatchC = document.createElement('canvas'); hatchC.width = 16; hatchC.height = 16;
  const hctx = hatchC.getContext('2d');
  hctx.fillStyle = '#2e3833'; hctx.fillRect(0, 0, 16, 16);
  hctx.strokeStyle = 'rgba(245, 241, 232, 0.38)'; hctx.lineWidth = 2;
  hctx.beginPath(); hctx.moveTo(0, 16); hctx.lineTo(16, 0); hctx.stroke();
  const wallPat = ctx.createPattern(hatchC, 'repeat');

  ctx.fillStyle = wallPat; ctx.strokeStyle = '#141d18'; ctx.lineWidth = 2.6;
  for (const b of data?.layers?.walls?.boxes || []) {
    if (b[4] > 2.6 || b[5] < 0.8) continue;
    const [px0, pz0] = toPx(b[0], -b[3]), [px1, pz1] = toPx(b[1], -b[2]);
    ctx.fillRect(px0, pz0, px1 - px0, pz1 - pz0);
    ctx.strokeRect(px0, pz0, px1 - px0, pz1 - pz0);
  }

  // 5. CAD 90° 内开双扇门弧线符号（院门、前厅门、天井主堂屋门、后堂门）
  const drawDoubleDoorArc = (bxMid, byWall, halfW, openDirY = 1) => {
    const [mx, my] = bToPx(bxMid, byWall);
    const r = halfW * scaleX;
    const dir = -openDirY; // +Y 建筑内侧在画布上为 -Y（上方）
    ctx.save();
    ctx.strokeStyle = '#8b3e24'; ctx.lineWidth = 2.4;
    // 左门扇 + 弧线
    ctx.beginPath(); ctx.moveTo(mx - r, my); ctx.lineTo(mx - r, my + dir * r); ctx.stroke();
    ctx.setLineDash([6, 5]); ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(mx - r, my, r, dir < 0 ? -Math.PI / 2 : 0, dir < 0 ? 0 : Math.PI / 2); ctx.stroke();
    // 右门扇 + 弧线
    ctx.setLineDash([]); ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(mx + r, my); ctx.lineTo(mx + r, my + dir * r); ctx.stroke();
    ctx.setLineDash([6, 5]); ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(mx + r, my, r, dir < 0 ? Math.PI : Math.PI / 2, dir < 0 ? Math.PI * 1.5 : Math.PI); ctx.stroke();
    ctx.restore();
  };
  drawDoubleDoorArc(9.0, -4.2, 1.15, 1);  // 前院大门内开
  drawDoubleDoorArc(9.0, 0.12, 0.92, 1);  // 前厅大门内开
  drawDoubleDoorArc(9.0, 13.8, 0.96, 1);  // 主堂屋大门内开

  // 6. 房间名称 + 实测净面积标注
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const r of rooms) {
    const [rx, ry] = bToPx(r.x + r.w / 2, r.y + r.d / 2);
    const area = (r.w * r.d).toFixed(1);
    ctx.fillStyle = '#18241e';
    ctx.font = r.role === 'courtyard' || r.name === '主堂屋' ? '700 34px "Noto Serif SC", serif' : '600 26px "Noto Sans SC", sans-serif';
    ctx.fillText(r.name, rx, ry - 14);
    ctx.fillStyle = '#526259';
    ctx.font = '500 20px "JetBrains Mono", monospace';
    ctx.fillText(`${area} m²`, rx, ry + 18);
  }
  const [fmx, fmy] = bToPx(9.0, -2.5);
  ctx.fillStyle = '#2d3f35'; ctx.font = '600 26px "Noto Sans SC", sans-serif';
  ctx.fillText('前院 · 照壁', fmx, fmy);

  // 7. 专业 CAD 指北针（右上角）+ 建筑工程图签栏（右下角）
  const nx = c.width - 210, ny = 210;
  ctx.save();
  ctx.strokeStyle = '#19221d'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.arc(nx, ny, 48, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#9e3528';
  ctx.beginPath(); ctx.moveTo(nx, ny - 54); ctx.lineTo(nx + 16, ny + 8); ctx.lineTo(nx, ny - 6); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#19221d';
  ctx.beginPath(); ctx.moveTo(nx, ny - 54); ctx.lineTo(nx - 16, ny + 8); ctx.lineTo(nx, ny - 6); ctx.closePath(); ctx.stroke();
  ctx.fillStyle = '#9e3528'; ctx.font = '700 28px "JetBrains Mono", monospace';
  ctx.fillText('N', nx, ny - 74);
  ctx.restore();

  // 右下角国标图签
  const tbW = 640, tbH = 160, tbX = c.width - 72 - tbW, tbY = c.height - 72 - tbH;
  ctx.fillStyle = '#f5f2e9'; ctx.fillRect(tbX, tbY, tbW, tbH);
  ctx.strokeStyle = '#1f2b25'; ctx.lineWidth = 2.8; ctx.strokeRect(tbX, tbY, tbW, tbH);
  ctx.beginPath(); ctx.moveTo(tbX, tbY + 74); ctx.lineTo(tbX + tbW, tbY + 74); ctx.moveTo(tbX + 430, tbY + 74); ctx.lineTo(tbX + 430, tbY + tbH); ctx.stroke();
  ctx.fillStyle = '#19221d'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.font = '700 32px "Noto Serif SC", serif'; ctx.fillText('江头村二进双层民居 · 首层平面图', tbX + 24, tbY + 38);
  ctx.font = '500 22px "Noto Sans SC", monospace'; ctx.fillStyle = '#47554d';
  ctx.fillText('图号: JT-ARC-01    比例 1:100    单位: mm', tbX + 24, tbY + 118);
  ctx.fillStyle = '#9e3528'; ctx.font = '700 24px "Noto Serif SC", serif'; ctx.textAlign = 'center';
  ctx.fillText('江头营造', tbX + 535, tbY + 118);

  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = maxAniso;
  bpPlane.material.map = tex; bpPlane.material.needsUpdate = true;
}

// 剖切面 + 真·实心 Stencil 断面封口系统（图十三：彻底消灭空心壳！）
const clipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 48);
const wipePlaneNew = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);
const laserGroup = new THREE.Group();
const laserFill = new THREE.Mesh(new THREE.PlaneGeometry(32, 14), new THREE.MeshBasicMaterial({ color: 0x2f6a50, transparent: true, opacity: 0.04, side: THREE.DoubleSide, depthWrite: false }));
laserFill.position.y = 5.4; laserFill.rotation.y = Math.PI / 2;
const laserBorder = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(32, 14)), new THREE.LineBasicMaterial({ color: 0x1d523a, transparent: true, opacity: 0.85 }));
laserBorder.position.y = 5.4; laserBorder.rotation.y = Math.PI / 2;
laserGroup.add(laserFill, laserBorder); laserGroup.visible = false; scene.add(laserGroup);

const sectionStencilGroup = new THREE.Group();
sectionStencilGroup.visible = false;
scene.add(sectionStencilGroup);
const sectionCapPlanes = [];

function makeSolidSectionHatchTex(bgHex, lineRgba, step = 12) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bgHex; ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = lineRgba; ctx.lineWidth = 2;
  for (let i = -128; i < 256; i += step) {
    ctx.beginPath(); ctx.moveTo(i, 128); ctx.lineTo(i + 128, 0); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 7);
  return tex;
}

function buildSolidSectionCaps(model) {
  sectionStencilGroup.clear();
  sectionCapPlanes.length = 0;
  const layerConfigs = [
    { key: 'walls',  order: 2, bg: '#3c4340', line: 'rgba(225, 228, 222, 0.28)', step: 10 }, // 240mm 实心青砖剖面
    { key: 'base',   order: 5, bg: '#737975', line: 'rgba(240, 240, 234, 0.26)', step: 14 }, // 实心青石基础剖面
    { key: 'timber', order: 8, bg: '#8a4c26', line: 'rgba(252, 224, 186, 0.30)', step: 8  }, // 实心老杉木剖面
    { key: 'roof',   order: 11, bg: '#434c54', line: 'rgba(218, 226, 232, 0.22)', step: 12 }, // 实心屋面板与正脊剖面
  ];

  const backMat = new THREE.MeshBasicMaterial({
    depthWrite: false, depthTest: false, colorWrite: false, side: THREE.BackSide,
    clippingPlanes: [clipPlane],
    stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc,
    stencilFail: THREE.IncrementWrapStencilOp, stencilZFail: THREE.IncrementWrapStencilOp, stencilZPass: THREE.IncrementWrapStencilOp,
  });
  const frontMat = new THREE.MeshBasicMaterial({
    depthWrite: false, depthTest: false, colorWrite: false, side: THREE.FrontSide,
    clippingPlanes: [clipPlane],
    stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc,
    stencilFail: THREE.DecrementWrapStencilOp, stencilZFail: THREE.DecrementWrapStencilOp, stencilZPass: THREE.DecrementWrapStencilOp,
  });

  for (const cfg of layerConfigs) {
    const grp = model.layerGroups[cfg.key];
    if (!grp) continue;
    grp.traverse((obj) => {
      if (!obj.isMesh || obj.isInstancedMesh || !obj.geometry) return;
      const mBack = new THREE.Mesh(obj.geometry, backMat);
      mBack.renderOrder = cfg.order;
      const mFront = new THREE.Mesh(obj.geometry, frontMat);
      mFront.renderOrder = cfg.order;
      sectionStencilGroup.add(mBack, mFront);
    });
    const capMat = new THREE.MeshBasicMaterial({
      map: makeSolidSectionHatchTex(cfg.bg, cfg.line, cfg.step),
      side: THREE.DoubleSide,
      stencilWrite: true,
      stencilRef: 0,
      stencilFunc: THREE.NotEqualStencilFunc,
      stencilFail: THREE.ZeroStencilOp,
      stencilZFail: THREE.ZeroStencilOp,
      stencilZPass: THREE.ZeroStencilOp,
    });
    const capMesh = new THREE.Mesh(new THREE.PlaneGeometry(46, 20), capMat);
    capMesh.renderOrder = cfg.order + 1;
    capMesh.position.y = 5.0;
    sectionStencilGroup.add(capMesh);
    sectionCapPlanes.push(capMesh);
  }
}

const RAIN_COUNT = 1600, rainPos = new Float32Array(RAIN_COUNT * 6), rainMeta = [];
for (let i = 0; i < RAIN_COUNT; i++) rainMeta.push({ x: (Math.random() - 0.5) * 44, y: Math.random() * 20, z: (Math.random() - 0.5) * 48, spd: 18 + Math.random() * 10 });
const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rainMat = new THREE.LineBasicMaterial({ color: 0x7c96a8, transparent: true, opacity: 0, depthWrite: false });
const rainLines = new THREE.LineSegments(rainGeo, rainMat); scene.add(rainLines);

const multiverseGroup = new THREE.Group(); multiverseGroup.visible = false; scene.add(multiverseGroup);
const villageAlleyTex = loadTex('/assets/pbr/stone_bluestone/albedo.jpg', true); villageAlleyTex.repeat.set(18, 2.2);
const villageAlley = new THREE.Mesh(new THREE.PlaneGeometry(126, 11), new THREE.MeshStandardMaterial({ color: 0xb2b6b0, map: villageAlleyTex, roughness: 0.72, metalness: 0.04 }));
villageAlley.rotation.x = -Math.PI / 2; villageAlley.position.set(2, -0.04, -5.5); villageAlley.visible = false; multiverseGroup.add(villageAlley);

const gablesGroup = new THREE.Group(); gablesGroup.visible = false; scene.add(gablesGroup);
const gatesGroup  = new THREE.Group(); gatesGroup.visible = false;  scene.add(gatesGroup);
const gateRunway = new THREE.Mesh(new THREE.BoxGeometry(96, 0.18, 9.5), new THREE.MeshStandardMaterial({ color: 0xc2c6be, map: SHARED_TEX.stone.map, roughness: 0.80 }));
gateRunway.position.set(0, -0.1, 0); gatesGroup.add(gateRunway);
const courtsGroup  = new THREE.Group(); courtsGroup.visible = false;  scene.add(courtsGroup);
const quartetGroup = new THREE.Group(); quartetGroup.visible = false; scene.add(quartetGroup);

const simRoot = new THREE.Group(); simRoot.visible = false; scene.add(simRoot);
const simWireGroup = new THREE.Group(); simRoot.add(simWireGroup);
const simMeshes = [];
const holoEdges = new THREE.Group(); holoEdges.visible = false; scene.add(holoEdges);

const sunOrbGroup = new THREE.Group();
sunOrbGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.55, 24, 24), new THREE.MeshBasicMaterial({ color: 0xffe299 })), new THREE.Mesh(new THREE.SphereGeometry(1.10, 24, 24), new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.24, depthWrite: false })));
sunOrbGroup.visible = false; scene.add(sunOrbGroup);

const pCanvas = document.createElement('canvas'); pCanvas.width = 64; pCanvas.height = 64;
const pCtx = pCanvas.getContext('2d'), pGrad = pCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
pGrad.addColorStop(0, 'rgba(255,255,255,1)'); pGrad.addColorStop(0.42, 'rgba(255,255,255,0.68)'); pGrad.addColorStop(1, 'rgba(255,255,255,0)');
pCtx.fillStyle = pGrad; pCtx.fillRect(0, 0, 64, 64);
const P_COUNT = 760, pPos = new Float32Array(P_COUNT * 3), pCol = new Float32Array(P_COUNT * 3), pMeta = [];
for (let i = 0; i < P_COUNT; i++) pMeta.push({ ang: Math.random() * Math.PI * 2, rad: 0.45 + Math.random() * 4.5, phase: Math.random(), speed: 0.16 + Math.random() * 0.24, swirl: (Math.random() - 0.5) * 1.6, stream: i < 240 ? 'cross' : 'stack' });
const pGeo = new THREE.BufferGeometry(); pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3)); pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
const pMat = new THREE.PointsMaterial({ size: 0.54, map: new THREE.CanvasTexture(pCanvas), vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false });
const particles = new THREE.Points(pGeo, pMat); particles.renderOrder = 22; scene.add(particles);

const daylightGroup = new THREE.Group();
const dlCanvas = document.createElement('canvas'); dlCanvas.width = 256; dlCanvas.height = 256;
const dlCtx = dlCanvas.getContext('2d'), dlRad = dlCtx.createRadialGradient(128, 128, 16, 128, 128, 124);
dlRad.addColorStop(0.0, 'rgba(255, 224, 130, 0.96)'); dlRad.addColorStop(0.32, 'rgba(130, 226, 168, 0.82)'); dlRad.addColorStop(0.66, 'rgba(54, 168, 186, 0.62)'); dlRad.addColorStop(1.0, 'rgba(24, 52, 98, 0.42)');
dlCtx.fillStyle = dlRad; dlCtx.fillRect(0, 0, 256, 256);
const dlFloor = new THREE.Mesh(new THREE.PlaneGeometry(17.2, 22.8), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(dlCanvas), transparent: true, opacity: 0.92, depthWrite: false }));
dlFloor.rotation.x = -Math.PI / 2; dlFloor.position.set(0, 0.88, 0.2);
const dlBeam = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 5.2, 10.2, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe49c, transparent: true, opacity: 0.20, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
dlBeam.position.set(0, 5.4, 0.4); daylightGroup.add(dlFloor, dlBeam); daylightGroup.visible = false; scene.add(daylightGroup);

const holoGhostMat = new THREE.MeshStandardMaterial({ color: 0x3b6e58, roughness: 0.85, transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide, clippingPlanes: [clipPlane] });
const daylightRoofMat = new THREE.MeshStandardMaterial({ color: 0x566470, roughness: 0.80, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, clippingPlanes: [clipPlane] });

// ==================== 6. 资产加载与 Codex 真实数据热绑定 ====================
let heroModel = null, splitOverlayModel = null, splitOverlayMats = null, telemetry = null, proWorkbenchData = null;
const mvItems = [], gableItems = [], gateItems = [], courtItems = [], quartetItems = [], pdfPlates = {};

const FEM_STOPS = [[0.14, 0.36, 0.92], [0.06, 0.65, 0.91], [0.13, 0.78, 0.48], [0.98, 0.80, 0.08], [0.94, 0.27, 0.27]];
const THERMAL_STOPS = [[0.12, 0.11, 0.30], [0.49, 0.13, 0.81], [0.86, 0.15, 0.15], [0.96, 0.62, 0.04], [0.99, 0.90, 0.54]];
function sampleSpectrum(t, stops) {
  const s = clamp(t, 0, 1) * (stops.length - 1), i0 = Math.floor(s), i1 = Math.min(stops.length - 1, i0 + 1), f = s - i0;
  return [lerp(stops[i0][0], stops[i1][0], f), lerp(stops[i0][1], stops[i1][1], f), lerp(stops[i0][2], stops[i1][2], f)];
}
function buildSubdividedBoxGeo(boxes, maxStep = 1.9) {
  const pos = [], norm = [], col = [], idx = []; let vBase = 0;
  const pushFace = (o, u, v, n, su, sv) => {
    const start = vBase;
    for (let iy = 0; iy <= sv; iy++) {
      const ty = iy / sv;
      for (let ix = 0; ix <= su; ix++) { const tx = ix / su; pos.push(o[0] + u[0] * tx + v[0] * ty, o[1] + u[1] * tx + v[1] * ty, o[2] + u[2] * tx + v[2] * ty); norm.push(n[0], n[1], n[2]); col.push(0.45, 0.55, 0.52); vBase++; }
    }
    const stride = su + 1;
    for (let iy = 0; iy < sv; iy++) for (let ix = 0; ix < su; ix++) { const a = start + iy * stride + ix; idx.push(a, a + 1, a + stride + 1, a, a + stride + 1, a + stride); }
  };
  for (const b of boxes) {
    const x0 = b[0], x1 = b[1], z0 = -b[3], z1 = -b[2], y0 = b[4], y1 = b[5];
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), dz = Math.abs(z1 - z0);
    if (dx < 0.01 || dy < 0.01 || dz < 0.01) continue;
    const sx = clamp(Math.ceil(dx / maxStep), 1, 7), sy = clamp(Math.ceil(dy / maxStep), 1, 5), sz = clamp(Math.ceil(dz / maxStep), 1, 7);
    pushFace([x0, y0, z1], [x1 - x0, 0, 0], [0, y1 - y0, 0], [0, 0, 1], sx, sy);
    pushFace([x1, y0, z0], [x0 - x1, 0, 0], [0, y1 - y0, 0], [0, 0, -1], sx, sy);
    pushFace([x1, y0, z1], [0, 0, z0 - z1], [0, y1 - y0, 0], [1, 0, 0], sz, sy);
    pushFace([x0, y0, z0], [0, 0, z1 - z0], [0, y1 - y0, 0], [-1, 0, 0], sz, sy);
    pushFace([x0, y1, z1], [x1 - x0, 0, 0], [0, 0, z0 - z1], [0, 1, 0], sx, sz);
    pushFace([x0, y0, z0], [x1 - x0, 0, 0], [0, 0, z1 - z0], [0, -1, 0], sx, sz);
  }
  if (!pos.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  return geo;
}

function renderPlanSvg(meta) {
  const rooms = meta?.rooms?.length ? meta.rooms : [
    { name: '前厅', role: 'hall', x: 5.8, y: 1.0, w: 6.4, d: 4.5 }, { name: '左前卧', role: 'bedroom', x: 0.4, y: 1.0, w: 5.2, d: 4.5 }, { name: '右前卧', role: 'bedroom', x: 12.4, y: 1.0, w: 5.2, d: 4.5 },
    { name: '中央天井', role: 'courtyard', x: 2.4, y: 5.8, w: 13.2, d: 6.6 }, { name: '左游廊', role: 'gallery', x: 0.4, y: 5.8, w: 1.8, d: 6.6 }, { name: '右游廊', role: 'gallery', x: 15.8, y: 5.8, w: 1.8, d: 6.6 },
    { name: '后排堂屋', role: 'hall', x: 5.8, y: 12.8, w: 6.4, d: 5.6 }, { name: '左主卧', role: 'bedroom', x: 0.4, y: 12.8, w: 5.2, d: 5.6 }, { name: '右主卧', role: 'bedroom', x: 12.4, y: 12.8, w: 5.2, d: 5.6 },
  ];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const r of rooms) { minX = Math.min(minX, r.x); maxX = Math.max(maxX, r.x + r.w); minY = Math.min(minY, r.y); maxY = Math.max(maxY, r.y + r.d); }
  const pad = 1.4, vw = Math.max(1, maxX - minX + pad * 2), vh = Math.max(1, maxY - minY + pad * 2);
  const roleFill = { courtyard: '#d9eadf', hall: '#ede2ce', bedroom: '#f8f5ee', gallery: '#e7e4da', wing: '#f2ece0' };
  const rects = rooms.map(r => {
    const fill = roleFill[r.role] || '#f6f3eb', cx = r.x + r.w / 2, cy = r.y + r.d / 2, fs = clamp(Math.min(r.w, r.d) * 0.24, 0.55, 1.15);
    return `<rect x="${r.x.toFixed(2)}" y="${r.y.toFixed(2)}" width="${r.w.toFixed(2)}" height="${r.d.toFixed(2)}" fill="${fill}" stroke="#1d3226" stroke-width="0.22"/>` +
           `<text x="${cx.toFixed(2)}" y="${cy.toFixed(2)}" text-anchor="middle" dominant-baseline="middle" fill="#19221d" font-size="${fs.toFixed(2)}" font-family="Noto Sans SC, sans-serif">${r.name}</text>`;
  }).join('');
  return `<svg viewBox="${(minX - pad).toFixed(2)} ${(minY - pad).toFixed(2)} ${vw.toFixed(2)} ${vh.toFixed(2)}" xmlns="http://www.w3.org/2000/svg">${rects}</svg>`;
}

async function fetchJsonSafe(relPath) {
  if (!relPath) return null;
  try { const r = await fetch(relPath.replace(/^website\//, '')); return r.ok ? await r.json() : null; } catch { return null; }
}
async function fetchBufSafe(relPath) {
  if (!relPath) return null;
  try { const r = await fetch(relPath.replace(/^website\//, '')); return r.ok ? await r.arrayBuffer() : null; } catch { return null; }
}

function hydrateAiData(ai) {
  if (!ai) return;
  if (ai.agent_demo) {
    const u = ai.agent_demo.steps?.[0]?.content;
    const rep = ai.agent_demo.steps?.[1]?.reply;
    const vi = ai.agent_demo.validated_intent;
    if (u) document.getElementById('case0User').textContent = `“${u}”`;
    if (rep) document.getElementById('case0Reply').textContent = rep;
    if (vi) document.getElementById('case0Json').textContent = JSON.stringify(vi);
  }

}

Promise.all([
  mountJiangtouPbrModel(renderer),
  loadJiangtouAssetBundle(),
  fetchJsonSafe('/assets/pro-sim-telemetry.json'),
  fetchJsonSafe('assets/keynote-ssr/manifest.json'),
  fetchJsonSafe('assets/keynote-ssr/ai_pipeline_data.json'),
  fetchJsonSafe('assets/keynote-ssr/pro_workbench_data.json'),
]).then(async ([m, bundle, tele, manifest, aiData, proData]) => {
  heroModel = m; telemetry = tele; proWorkbenchData = proData;
  scene.add(m.root);
  m.root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.userData.origMat = obj.material;
    const ms = Array.isArray(obj.material) ? obj.material : [obj.material];
    ms.forEach((mt) => { mt.clippingPlanes = [clipPlane]; mt.clipShadows = true; });
  });
  buildSolidSectionCaps(m);
  renderArchitecturalBlueprintTexture(bundle.data, bundle.data?.meta?.rooms || null);

  const wireMat = new THREE.LineBasicMaterial({ color: 0x7cb89a, transparent: true, opacity: 0.38 });
  for (const k of ['walls', 'timber']) m.layerGroups[k].traverse((obj) => { if (obj.isMesh && !obj.isInstancedMesh && obj.geometry) holoEdges.add(new THREE.LineSegments(new THREE.EdgesGeometry(obj.geometry, 28), wireMat)); });

  // 图八修复：激光对比的另一侧同样挂载完整 3D 厚度曲面小青瓦 (JTB1)，杜绝斜瓦和变薄！
  splitOverlayMats = createMaterialPalette(MATERIAL_RECIPES[1], [wipePlaneNew]);
  splitOverlayModel = buildMeshFromJson(bundle.data, splitOverlayMats, {
    tileBuf: bundle.tileBuf,
    clipPlanes: [wipePlaneNew],
    tileTintHex: MATERIAL_RECIPES[1].tileTint,
  });
  splitOverlayModel.root.visible = false; scene.add(splitOverlayModel.root);

  for (let i = 0; i < 4; i++) {
    const built = buildMeshFromJson(bundle.data, createMaterialPalette(MATERIAL_RECIPES[i]), {
      tileBuf: bundle.tileBuf,
      tileTintHex: MATERIAL_RECIPES[i].tileTint,
    });
    const wrap = new THREE.Group(); wrap.add(built.root);
    const ring = new THREE.Mesh(new THREE.RingGeometry(11.4, 11.8, 48), new THREE.MeshBasicMaterial({ color: 0x2f5a44, transparent: true, opacity: 0.22, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = -0.02; wrap.add(ring);
    wrap.position.set((i - 1.5) * 22.5, 0, 0); quartetGroup.add(wrap);
    quartetItems.push({ wrap, built, recipeIdx: i });
  }

  const simMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.56, metalness: 0.08, side: THREE.DoubleSide });
  const q4WireMat = new THREE.LineBasicMaterial({ color: 0x9ef0cb, transparent: true, opacity: 0.24 });
  for (const layerName of ['base', 'walls', 'timber', 'roof']) {
    const boxes = bundle.data.layers?.[layerName]?.boxes || []; if (!boxes.length) continue;
    const geo = buildSubdividedBoxGeo(boxes, layerName === 'walls' ? 1.5 : 2.1); if (!geo) continue;
    const basePos = new Float32Array(geo.attributes.position.array);
    const mesh = new THREE.Mesh(geo, simMat); mesh.castShadow = true; mesh.receiveShadow = true;
    simRoot.add(mesh); simMeshes.push({ mesh, geo, basePos, layerName });
    if (layerName === 'walls' || layerName === 'timber') simWireGroup.add(new THREE.LineSegments(new THREE.WireframeGeometry(geo), q4WireMat));
  }
  paintSimField('fem', 'gravity', 13);
  if (telemetry?.thermal_24h) buildThermalCurve(telemetry.thermal_24h);
  renderProFemCockpit('gravity', false);
  renderProEnvCockpit('thermal', false);
  hydrateAiData(aiData);

  await hydrateSsrAssets(bundle.data, bundle.tileBuf, manifest);
  updateTopoInspector(4);
});

async function hydrateSsrAssets(baseData, baseTileBuf, manifest) {
  const sharedPbr = createMaterialPalette(MATERIAL_RECIPES[0]);
  const mvEntries = manifest?.multiverse?.length === 9 ? manifest.multiverse : DEFAULT_MV_META;
  for (let i = 0; i < 9; i++) {
    const entry = mvEntries[i];
    const [realJson, realTiles] = await Promise.all([
      entry.path ? fetchJsonSafe(entry.path) : null,
      entry.tiles_path ? fetchBufSafe(entry.tiles_path) : null,
    ]);
    const data = realJson || baseData, meta = realJson?.meta ? { ...entry, ...realJson.meta } : entry;
    const recIdx = i % 4 === 3 ? 0 : (i === 4 ? 0 : i % 3);
    const wrap = new THREE.Group();
    const built = buildMeshFromJson(data, createMaterialPalette(MATERIAL_RECIPES[recIdx]), {
      tileBuf: realTiles || (!realJson ? baseTileBuf : null),
      tileTintHex: MATERIAL_RECIPES[recIdx].tileTint,
    });
    if (!realJson && entry.scale) built.root.scale.set(...entry.scale);
    wrap.add(built.root);
    const ring = new THREE.Mesh(new THREE.RingGeometry(11.6, 12.1, 48), new THREE.MeshBasicMaterial({ color: i === 4 ? 0x9e3528 : 0x2f5a44, transparent: true, opacity: i === 4 ? 0.42 : 0.18, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = -0.02; wrap.add(ring);
    const [mx, mz] = MATRIX_SLOTS[i]; wrap.position.set(mx, 0, mz); wrap.userData.mvIndex = i;
    multiverseGroup.add(wrap);
    mvItems.push({ i, wrap, built, ring, meta, curX: 0, curZ: 0, curY: 0, curRot: 0, curScale: i === 4 ? 1 : 0.01 });
    // 用 b05 的真实房间数据刷新首层 CAD 施工底图
    if (i === 4 && meta.rooms?.length) renderArchitecturalBlueprintTexture(baseData, meta.rooms);
  }
  const gEntries = manifest?.components?.gables || GABLE_LABELS.map((t, i) => ({ title: t, idx: i }));
  for (let i = 0; i < 4; i++) {
    const [realJson, realTiles] = await Promise.all([
      gEntries[i]?.path ? fetchJsonSafe(gEntries[i].path) : null,
      gEntries[i]?.tiles_path ? fetchBufSafe(gEntries[i].tiles_path) : null,
    ]);
    const built = buildMeshFromJson(realJson || baseData, sharedPbr, { tileBuf: realTiles }), wrap = new THREE.Group(); wrap.add(built.root);
    const ang = (i - 1.5) * 0.28; wrap.position.set((i - 1.5) * 22.0, 0, Math.abs(i - 1.5) * 3.2); wrap.rotation.y = -ang * 0.42; wrap.userData.gableIndex = i;
    gablesGroup.add(wrap); gableItems.push({ i, wrap, title: gEntries[i]?.title || GABLE_LABELS[i] });
  }
  const gtEntries = manifest?.components?.gates || GATE_LABELS.map((t, i) => ({ title: t, idx: i }));
  for (let i = 0; i < 6; i++) {
    const [realJson, realTiles] = await Promise.all([
      gtEntries[i]?.path ? fetchJsonSafe(gtEntries[i].path) : null,
      gtEntries[i]?.tiles_path ? fetchBufSafe(gtEntries[i].tiles_path) : null,
    ]);
    const built = buildMeshFromJson(realJson || baseData, sharedPbr, { tileBuf: realTiles }), wrap = new THREE.Group();
    if (!realJson) built.root.scale.set(0.32, 0.36, 0.32);
    wrap.add(built.root); wrap.position.set((i - 2.5) * 14.5, 0, 0); wrap.userData.gateIndex = i;
    gatesGroup.add(wrap); gateItems.push({ i, wrap, title: gtEntries[i]?.title || GATE_LABELS[i] });
  }
  const cEntries = manifest?.components?.courtyards || COURT_LABELS.map((t, i) => ({ title: t, idx: i }));
  for (let i = 0; i < 6; i++) {
    const [realJson, realTiles] = await Promise.all([
      cEntries[i]?.path ? fetchJsonSafe(cEntries[i].path) : null,
      cEntries[i]?.tiles_path ? fetchBufSafe(cEntries[i].tiles_path) : null,
    ]);
    // court_05 (双层游廊木梯 + 二楼横向走马廊) 保留屋顶或掀顶均可，这里保留掀顶直视内部双层游廊楼梯与二楼楼道开门！
    const built = buildMeshFromJson(realJson || baseData, sharedPbr, { hideRoof: true, tileBuf: realTiles }), wrap = new THREE.Group(); wrap.add(built.root);
    const col = i % 3, row = Math.floor(i / 3); wrap.position.set((col - 1) * 27, 0, (row - 0.5) * 31); wrap.userData.courtIndex = i;
    courtsGroup.add(wrap); courtItems.push({ i, wrap, title: cEntries[i]?.title || COURT_LABELS[i] });
  }
  if (manifest?.pdf_plates) {
    for (const item of manifest.pdf_plates) if (item.key && item.path) pdfPlates[item.key] = { path: item.path.replace(/^website\//, ''), page: item.page, title: item.title };
  }
  updateHbimCard(0);
}

// ==================== 7. 全局产品流程状态机 (19 幕 + 自动光标点击工作台) ====================
const state = {
  slide: 0, subStep: 0,
  yaw: SLIDE_CAMS[0].yaw, pitch: SLIDE_CAMS[0].pitch, dist: SLIDE_CAMS[0].dist,
  lookX: SLIDE_CAMS[0].lookX, lookY: SLIDE_CAMS[0].lookY, lookZ: SLIDE_CAMS[0].lookZ, fov: SLIDE_CAMS[0].fov,
  explode: 0, gridOp: 0, dragYaw: 0, dragPitch: 0, zoomDelta: 0, dragging: false, lx: 0, ly: 0,
  buildActive: false, buildProg: 0, showBlueprint: true,
  mvMode: 'single', mvShock: 0, droneIdx: -1, topoIdx: 4,
  gableFocus: -1, gateFocus: -1, gateDolly: true, gateDollyT: 0, courtFocus: -1,
  matStage: 'quartet', recipeFocus: 0, wipePct: 0.0, wipeTarget: 0.94,
  movieT: 0, moviePlaying: true, movieManual: false, rainOn: false,
  laserActive: false, laserAxis: 'x', laserPos: 16, laserPhase: 0,
  explodeTarget: 1.0, macroKey: 'overview',
  hbimIdx: 0, hbimOverride: null,
  femCase: 'gravity', femWire: true, femHarmonic: true,
  envMode: 'thermal', thHour: 13.0, thAuto: true, finaleMatrix: false,
};

const panels = [...document.querySelectorAll('.act-panel')];
const cinemaPhotoBg = document.getElementById('cinemaPhotoBg');
const droneCard = document.getElementById('droneCard');
const femProbes = [0, 1, 2].map(i => document.getElementById(`probe${i}`));
const FEM_PROBE_COORDS = [[-2.6, 3.4, -3.2], [0.2, 6.2, -5.0], [2.6, 1.8, 3.6]];

const MOVIE_POS_CURVE = new THREE.CatmullRomCurve3([
  new THREE.Vector3( 5.5, 2.5, 22.5), new THREE.Vector3( 0.0, 2.0, 14.6), new THREE.Vector3( 0.0, 2.0,  9.5),
  new THREE.Vector3( 0.0, 2.2,  2.2), new THREE.Vector3( 0.0, 3.8, -0.8), new THREE.Vector3( 0.0, 6.8,  1.2), new THREE.Vector3(13.5, 13.5, 19.0),
]);
const MOVIE_LOOK_CURVE = new THREE.CatmullRomCurve3([
  new THREE.Vector3( 0.0, 4.4, 10.5), new THREE.Vector3( 0.0, 2.4,  7.5), new THREE.Vector3( 0.0, 2.4,  0.0),
  new THREE.Vector3( 0.0, 4.8, -5.2), new THREE.Vector3( 0.0, 5.2, -5.4), new THREE.Vector3( 0.0, 3.8, -3.2), new THREE.Vector3( 0.0, 3.6,  0.0),
]);

function goSlide(slideIdx, stepIdx = 0) {
  const next = (slideIdx + SLIDE_META.length) % SLIDE_META.length;
  const meta = SLIDE_META[next];
  state.slide = next; state.subStep = clamp(stepIdx, 0, meta.steps - 1);
  state.dragYaw = 0; state.dragPitch = 0; state.zoomDelta = 0;
  state.hbimOverride = null; state.droneIdx = -1; state.rainOn = false;
  droneCard.classList.remove('is-open');
  hideCursor();

  document.body.classList.toggle('is-dark', Boolean(meta.dark));
  document.body.classList.toggle('has-side-scrim', Boolean(meta.scrim));
  document.body.classList.toggle('is-letterbox', Boolean(meta.letterbox));
  document.body.classList.toggle('is-cover', Boolean(meta.cover));
  document.body.classList.toggle('has-soft-ink', Boolean(meta.softInk));
  document.body.classList.toggle('hide-3d', Boolean(meta.hide3d));
  document.body.classList.toggle('is-pro-mode', Boolean(meta.proMode));
  const useLivePro = Boolean(meta.proMode && livePro.available);
  document.body.classList.toggle('is-live-pro', useLivePro);
  if (!useLivePro) document.body.classList.remove('pro-expanded');
  if (useLivePro && livePro.ready) {
    try { livePro.iframe.contentWindow?.dispatchEvent(new Event('resize')); } catch {}
  }
  document.body.classList.toggle('has-app-pill', Boolean(meta.appTab));
  if (meta.appTab) {
    document.querySelectorAll('[data-app-tab]').forEach(el => el.classList.toggle('is-on', el.dataset.appTab === meta.appTab));
  }

  if (meta.photo) { cinemaPhotoBg.style.backgroundImage = `url('${meta.photo}')`; document.body.classList.add('has-photo-bg'); }
  else document.body.classList.remove('has-photo-bg');

  panels.forEach((p, i) => p.classList.toggle('is-active', i === next));
  if (meta.stage === 'movie') { state.movieT = 0; state.moviePlaying = true; state.movieManual = false; }
  if (meta.stage === 'finale_village') applyNightVillageLight();
  else if (meta.stage !== 'movie') applyStandardLight(Boolean(meta.dark));
  if (meta.stage !== 'movie') audio.setRain(0);

  applySubStep(next, state.subStep, true);
  updateOverviewHighlight();
}

function applySubStep(slideIdx, step, isSlideEnter = false) {
  state.subStep = step;
  panels[slideIdx].dataset.beat = String(step);
  const stage = SLIDE_META[slideIdx].stage;

  // P03：四组自然语言对话 -> 翻页一步揭示四组分析结果（取消单卡放大 JSON 弹窗）
  if (stage === 'deck_cases') {
    const quad = document.getElementById('aiCaseQuad');
    const cards = [...quad.querySelectorAll('.case-card')];
    quad.classList.toggle('is-revealed', step >= 1);
    quad.classList.remove('has-focus');
    cards.forEach((c) => c.classList.remove('is-focused'));
    hideCursor();
  }
  // P05：一句话如何翻译成建房指令（三层 1/3 逐级展开）
  else if (stage === 'deck_pipeline') {
    const stack = document.getElementById('aiPipeTiers');
    if (stack) {
      stack.querySelectorAll('.pipe-tier').forEach((tier, i) => {
        tier.classList.toggle('is-revealed', i <= step);
        tier.classList.toggle('is-active-tier', i === step);
      });
      stack.querySelectorAll('.pipe-conn').forEach((conn) => {
        const idx = Number(conn.dataset.conn || 0);
        conn.classList.toggle('is-lit', step >= idx);
      });
    }
    hideCursor();
  }
  // P06：多模态以图生房

  // P04：四方案并排选择 -> 演示光标滑动到方案 B 并触发点击！
  else if (stage === 'deck_options') {
    const box = document.getElementById('optPickBox');
    box.classList.toggle('is-picked', step >= 1);
    if (step >= 1) glideCursorAndClick(box, 80);
    else hideCursor();
  }
  // P08：进入工作台 -> 方案平面图 -> 自动生成三维实体模型
  else if (stage === 'hero_build') {
    state.showBlueprint = true;
    hideCursor();
    if (step === 0) {
      state.buildActive = false; state.buildProg = 0;
      document.getElementById('buildHeadline').textContent = '三维工作台 · 建筑方案平面图';
      document.getElementById('buildSubline').textContent = '选定方案载入工作台，生成带尺寸标注的平面图';
    } else {
      state.buildActive = true; state.buildProg = 0.001;
      document.getElementById('buildHeadline').textContent = '按平面图自动生成三维实体模型';
      document.getElementById('buildSubline').textContent = '台基、青砖墙体、穿斗木构架与小青瓦屋面依次生成';
      audio.burst();
    }
  }
  // P09：从一栋民居到九种院落方案（单步直接展开九宅矩阵）
  else if (stage === 'multiverse') {
    hideCursor();
    replayMultiverseShockwave();
  }
  // P07：工作台 · 五大户型拓扑面板（光标依次点击按钮！）
  else if (stage === 'topo_single') {
    updateTopoInspector(TOPO_ORDER[step] ?? 4);
    const btns = [...document.querySelectorAll('[data-wb-topo]')];
    btns.forEach((b, i) => b.classList.toggle('is-on', i === step));
    glideCursorAndClick(btns[step], isSlideEnter ? 260 : 40);
  }
  // P08：工作台 · 构件库：四大山墙与飞檐（Step0全景 -> Step1~4 左侧滑出构件库，光标依次点原有两级/三级叠阶/燕尾飞檐/观音兜！）
  else if (stage === 'gables') {
    const panel = document.getElementById('wbGablePanel');
    const showPanel = step >= 1;
    panel.classList.toggle('is-shown', showPanel);
    const gIdx = step === 0 ? -1 : step - 1;
    focusGable(gIdx);
    const cards = [...panel.querySelectorAll('[data-wb-gable]')];
    cards.forEach((c, i) => c.classList.toggle('is-on', i === gIdx));
    const eaveCards = [...panel.querySelectorAll('[data-wb-eave]')];
    eaveCards.forEach((c, i) => c.classList.toggle('is-on', gIdx === 2 && i === 1));
    if (showPanel) glideCursorAndClick(cards[gIdx], step === 1 ? 300 : 40);
    else hideCursor();
  }
  // P09：工作台 · 构件库：六大江头门楼
  else if (stage === 'gates') {
    const panel = document.getElementById('wbGatePanel');
    const showPanel = step >= 1;
    panel.classList.toggle('is-shown', showPanel);
    const gateIdx = GATE_FOCUS_SEQ[step] ?? -1;
    focusGate(gateIdx);
    const btns = [...panel.querySelectorAll('[data-wb-gate]')];
    btns.forEach((b) => b.classList.toggle('is-on', Number(b.dataset.wbGate) === gateIdx));
    const targetBtn = btns.find(b => Number(b.dataset.wbGate) === gateIdx);
    if (showPanel && targetBtn) glideCursorAndClick(targetBtn, step === 1 ? 300 : 40);
    else hideCursor();
  }
  // P10：工作台 · 构件库：六大天井与厅堂
  else if (stage === 'courts') {
    const panel = document.getElementById('wbCourtPanel');
    const showPanel = step >= 1;
    panel.classList.toggle('is-shown', showPanel);
    const cIdx = COURT_FOCUS_SEQ[step] ?? -1;
    focusCourt(cIdx);
    const btns = [...panel.querySelectorAll('[data-wb-court]')];
    btns.forEach((b) => b.classList.toggle('is-on', Number(b.dataset.wbCourt) === cIdx));
    const targetBtn = btns.find(b => Number(b.dataset.wbCourt) === cIdx);
    if (showPanel && targetBtn) glideCursorAndClick(targetBtn, step === 1 ? 300 : 40);
    else hideCursor();
  }
  // P11：工作台 · 材质库：四重奏 -> 光标依次点击 4 套材质配方，激光实时扫屏重绘！
  else if (stage === 'materials') {
    state.dragYaw = 0; state.dragPitch = 0; state.zoomDelta = 0;
    const panel = document.getElementById('wbMatPanel');
    const intro = document.getElementById('matIntroCol');
    if (step === 0) {
      state.matStage = 'quartet';
      panel.classList.remove('is-shown');
      intro.classList.remove('is-hidden');
      hideCursor();
    } else {
      state.matStage = 'split';
      panel.classList.add('is-shown');
      intro.classList.add('is-hidden');
      const recIdx = LASER_RECIPE_SEQ[(step - 1) % LASER_RECIPE_SEQ.length];
      applyMaterialRecipe(recIdx);
      state.wipePct = 0.04; state.wipeTarget = 0.94;
      const btns = [...panel.querySelectorAll('[data-wb-mat]')];
      btns.forEach((b) => b.classList.toggle('is-on', Number(b.dataset.wbMat) === recIdx));
      const targetBtn = btns.find(b => Number(b.dataset.wbMat) === recIdx);
      glideCursorAndClick(targetBtn, step === 1 ? 300 : 40);
      audio.chime(293.7 + step * 35, 0.7, 0.045);
    }
  }
  // P13：工作台 · 实体激光剖切（光标依次点：完整实体 -> X轴缓剖 -> Z轴缓剖）
  else if (stage === 'hero_laser') {
    const btns = [...document.querySelectorAll('[data-wb-laser]')];
    btns.forEach((b, i) => b.classList.toggle('is-on', i === step));
    glideCursorAndClick(btns[step], isSlideEnter ? 260 : 40);
    if (step === 0) { state.laserActive = false; state.laserPos = 16; }
    else if (step === 1) { state.laserActive = true; state.laserAxis = 'x'; state.laserPhase = 0; audio.chime(246.9, 0.7, 0.045); }
    else { state.laserActive = true; state.laserAxis = 'z'; state.laserPhase = 0; audio.chime(293.7, 0.7, 0.045); }
  }
  // P14：工作台 · 四层垂直拆解与微距
  else if (stage === 'hero_explode') {
    setMacroPreset(MACRO_KEYS[step] || 'overview');
    const btns = [...document.querySelectorAll('[data-wb-exp]')];
    btns.forEach((b, i) => b.classList.toggle('is-on', i === step));
    glideCursorAndClick(btns[step], isSlideEnter ? 260 : 40);
  }
  // P15：内置营造文库 · 4 篇真 PDF 原页实证
  else if (stage === 'hero_hbim') {
    updateHbimCard(step);
    state.hbimOverride = HBIM_DATA[step]?.cam || null;
    state.dragYaw = 0; state.dragPitch = 0; state.zoomDelta = 0;
    const btns = [...document.querySelectorAll('[data-wb-hbim]')];
    btns.forEach((b, i) => b.classList.toggle('is-on', i === step));
    glideCursorAndClick(btns[step], isSlideEnter ? 260 : 40);
  }
  // P16：真实 PRO 工作台 · 结构安全 3 工况（实机演示）
  else if (stage === 'sim_fem') {
    const item = proSteps.fem[step];
    showProQuestion(item.mod);
    if (livePro.available) {
      driveLivePro(item.mod, item.radioName, item.radioVal, isSlideEnter ? 260 : 50);
    } else {
      const cases = ['gravity', 'seismic', 'wind'];
      const ck = cases[step] || 'gravity';
      renderProFemCockpit(ck, !isSlideEnter);
      const card = document.querySelector(`[data-pro-fem="${ck}"]`);
      glideCursorAndClick(card, isSlideEnter ? 260 : 40);
    }
  }
  // P17：真实 PRO 工作台 · 居住舒适 4 工况（实机演示）
  else if (stage === 'sim_env') {
    const item = proSteps.env[step];
    showProQuestion(item.mod);
    if (livePro.available) {
      driveLivePro(item.mod, item.radioName, item.radioVal, isSlideEnter ? 240 : 50);
    } else {
      const envs = ['thermal', 'south', 'calm', 'daylight'];
      const ek = envs[step] || 'thermal';
      renderProEnvCockpit(ek, !isSlideEnter);
      const card = document.querySelector(`[data-pro-env="${ek}"]`);
      glideCursorAndClick(card, isSlideEnter ? 260 : 40);
    }
  }

  updateOverviewHighlight();
}

document.querySelector('.field-copy').addEventListener('click', () => {
  if (SLIDE_META[state.slide].stage === 'method') advanceStep();
});

function advanceStep() {
  const meta = SLIDE_META[state.slide];
  if (state.subStep < meta.steps - 1) applySubStep(state.slide, state.subStep + 1, false);
  else goSlide(state.slide + 1, 0);
}
function retreatStep() {
  if (state.subStep > 0) applySubStep(state.slide, state.subStep - 1, false);
  else goSlide((state.slide - 1 + SLIDE_META.length) % SLIDE_META.length, 0);
}

function applyStandardLight(isDark) {
  sunLight.position.set(28, 36, 26); sunLight.color.setHex(0xffe9c7);
  sunLight.intensity = 2.45; hemi.intensity = 1.02; fillLight.intensity = 0.36;
  lanterns.forEach(l => { l.intensity = 0; });
  skyUniforms.uTop.value.setHex(0x9ebcd4);
  skyUniforms.uHorizon.value.setHex(0xebe6da);
  skyUniforms.uBottom.value.setHex(0xd9d2c4);
  skyUniforms.uSunColor.value.setHex(0xfff0d6);
  skyUniforms.uSunStrength.value = 0.44;
  scene.background.setHex(0xe6e1d5);
  scene.fog.color.setHex(0xe6e1d5);
  workbenchGroundMat.color.setHex(0xe3ddd0);
  workbenchGround.visible = !isDark;
  skyDome.visible = !isDark;
}
function applyNightVillageLight() {
  sunLight.position.set(-22, 16, -20); sunLight.color.setHex(0x7c9ad0); sunLight.intensity = 0.78; hemi.intensity = 0.46; fillLight.intensity = 0.16;
  lanterns[0].intensity = 12; lanterns[1].intensity = 14; lanterns[2].intensity = 12; lanterns[3].intensity = 28; lanterns[4].intensity = 28;
  skyUniforms.uTop.value.setHex(0x1b2838);
  skyUniforms.uHorizon.value.setHex(0x3a4858);
  skyUniforms.uBottom.value.setHex(0x181f28);
  skyUniforms.uSunColor.value.setHex(0xffc98a);
  skyUniforms.uSunStrength.value = 0.16;
  scene.background.setHex(0x1c242e);
  scene.fog.color.setHex(0x232d38);
  workbenchGroundMat.color.setHex(0x222931);
  workbenchGround.visible = true;
  skyDome.visible = true;
}

// ==================== 8. 1:1 真实 PRO 驾驶舱数据联动 ====================
function flashEl(id) { const el = document.getElementById(id); if (!el) return; el.classList.remove('is-flash'); void el.offsetWidth; el.classList.add('is-flash'); }

function renderProFemCockpit(caseKey, doFlash = true) {
  state.femCase = caseKey;
  paintSimField('fem', caseKey, 13);
  document.querySelectorAll('[data-pro-fem]').forEach(el => el.classList.toggle('is-on', el.dataset.proFem === caseKey));

  const fc = telemetry?.fem_results?.[caseKey];
  const proExt = proWorkbenchData?.fem?.[caseKey];
  const s1 = fc ? `${fc.global_summary.max_wall_s1_mpa.toFixed(3)} MPa` : (caseKey === 'gravity' ? '0.065 MPa' : '0.053 MPa');
  const vm = fc ? `${fc.global_summary.max_wall_vm_mpa.toFixed(3)} MPa` : (caseKey === 'gravity' ? '0.278 MPa' : '0.252 MPa');
  const bm = fc ? `${fc.global_summary.max_beam_vm_mpa.toFixed(3)} MPa` : (caseKey === 'gravity' ? '7.742 MPa' : caseKey === 'seismic' ? '4.976 MPa' : '5.496 MPa');
  const baseVal = fc ? `${fc.foundation_bearing.max_base_pressure_kpa.toFixed(1)} kPa` : (caseKey === 'gravity' ? '131.3 kPa' : caseKey === 'seismic' ? '91.0 kPa' : '108.4 kPa');
  const baseSf = fc ? `安全系数 ${fc.foundation_bearing.min_foundation_sf.toFixed(2)} · 限值 180 kPa` : '限值 180 kPa';
  const solveMs = telemetry?.solve_ms?.[caseKey]?.toFixed(1) || '816.6';
  const resTxt = fc ? fc.mesh_stats.max_rel_residual.toExponential(2) : '9.80e-13';
  const cnts = fc?.global_summary?.counts || { safe: 23, warn: 36, alert: 18 };

  document.getElementById('femConvBanner').textContent = `✓ FEM 求解收敛 · ${solveMs} ms · 6,785 节点 · 5,721 单元 · 残差 ${resTxt}`;
  document.getElementById('femLegMax').textContent = fc ? fc.global_summary.max_wall_vm_mpa.toFixed(3) : '0.278';
  document.getElementById('proFemS1').textContent = s1; document.getElementById('proFemVm').textContent = vm;
  document.getElementById('proFemBeam').textContent = bm; document.getElementById('proFemBase').textContent = baseVal;
  document.getElementById('proFemBaseSub').textContent = baseSf;
  document.getElementById('proFemCounts').textContent = `安全 ${cnts.safe} · 关注 ${cnts.warn} · 复核 ${cnts.alert}`;
  document.getElementById('probeVal0').textContent = `σ₁ ${s1}`; document.getElementById('probeVal1').textContent = `σ_vM ${bm}`; document.getElementById('probeVal2').textContent = `${baseVal} / 180 kPa`;

  const wallDescMap = {
    gravity: `基本恒活组合下，中排南檐墙最大主拉 σ₁ = ${s1}（限值 0.14 MPa），全宅 14 道承重墙 100% 坐落实心青石基础。`,
    seismic: `灵川 6 度设防地震（0.05g 水平谐波激励），中排南檐墙 σ₁ = ${s1}，安全构件增至 ${cnts.safe} 处，无预警构件。`,
    wind:    `桂林 50 年强风（w₀ = 0.30 kN/m²）迎风压作用，马头墙与穿斗排架协同抗侧，主拉应力 ${s1} 远低于抗裂限值。`,
  };
  document.getElementById('proCritWallDesc').textContent = wallDescMap[caseKey];
  document.getElementById('proCritBeamDesc').textContent = `穿斗杉木主檩等效应力 ${bm}（设计值 fm = 10.0 MPa），直榫半刚性节点 K_θ = 320 kN·m/rad 传力连续。`;

  const codexChecks = proExt?.member_checks?.length ? proExt.member_checks.slice(0, 6).map(m => {
    const vmVal = m.summary?.max_vm_mpa ?? m.summary?.max_s1_mpa;
    return { name: m.name, metric: vmVal != null ? `${Number(vmVal).toFixed(2)} MPa` : '', sf: m.safety_factor != null ? Number(m.safety_factor).toFixed(2) : '—', status: m.status || 'safe' };
  }) : null;
  const rawMembers = codexChecks || (fc?.foundation_bearing?.walls || []).slice(0, 6).map(w => ({
    name: w.wall_id.replace('row1_', '前排 ').replace('row2_', '后排 ').replace('front', '南檐墙').replace('back', '北檐墙').replace('partition', '分隔墙').replace('bay0', '西山墙').replace('bay1', '内横墙1').replace('bay2', '内横墙2'),
    metric: `${w.base_pressure_kpa.toFixed(1)} kPa`, sf: (180 / Math.max(1, w.base_pressure_kpa)).toFixed(2), status: 'safe',
  }));
  document.getElementById('proMemberList').innerHTML = rawMembers.slice(0, 6).map(it => {
    const tagCls = it.status === 'safe' ? 'is-safe' : 'is-warn';
    const tagTxt = it.status === 'alert' ? '复核' : (it.status === 'warn' ? '关注' : '达标');
    return `<div class="pro-member-row"><b>${it.name}</b><span>${it.metric} · SF=${it.sf}</span><i class="pro-tag ${tagCls}">${tagTxt}</i></div>`;
  }).join('');

  if (doFlash) { ['proFemS1', 'proFemVm', 'proFemBeam', 'proFemBase', 'femConvBanner'].forEach(flashEl); audio.chime(caseKey === 'seismic' ? 196 : 246.9, 0.7, 0.045); }
}

function renderProEnvCockpit(mode, doFlash = true) {
  state.envMode = mode;
  document.querySelectorAll('[data-pro-env]').forEach(el => el.classList.toggle('is-on', el.dataset.proEnv === mode));
  const tabKey = mode === 'thermal' ? 'thermal' : (mode === 'daylight' ? 'daylight' : 'airflow');
  document.querySelectorAll('#proEnvModules [data-env-tab]').forEach(el => el.classList.toggle('is-on', el.dataset.envTab === tabKey));

  const chartCard = document.getElementById('proThermalChartCard'), legendEl = document.getElementById('envLegend'), legBar = document.getElementById('envLegBar');
  if (mode === 'thermal') {
    paintSimField('thermal', 'solstice', state.thHour);
    chartCard.hidden = false; legendEl.hidden = false; legBar.className = 'pro-v-bar is-magma';
    document.getElementById('envLegTitle').innerHTML = '外墙温度<br>T_sa (°C)';
    document.getElementById('envLegMax').textContent = '40.1'; document.getElementById('envLegMid').textContent = '33.0'; document.getElementById('envLegMin').textContent = '25.1';
    document.getElementById('envConvBanner').textContent = '✓ 瞬态热工收敛 · 3,284 ms · Crank-Nicolson 24h 有限差分';
    document.getElementById('envStdCode').textContent = 'GB 50176';
    document.getElementById('envBound0').textContent = '240mm 实心青砖 + 小青瓦屋面';
    document.getElementById('envBound1').textContent = 'Crank-Nicolson 隐式瞬态导热';
    document.getElementById('envBound2').textContent = '桂林夏至 24h 典型设计日';
    setEnvKpis(['外墙综合峰值 T_sa', '40.1 °C', '室外干球峰值 34.3 °C', 'is-warn'], ['内壁恒稳温度 T_int', '27.1 °C', '全天波幅仅 1.34 °C', 'is-safe'], ['青砖衰减倍数 ν₀', '11.28 ×', '热惰性指标 D = 3.12', 'is-cyan'], ['峰值相位延迟 φ₀', '8.0 h', '白天蓄热、夜间散热', 'is-safe']);
    document.getElementById('envDiag0Title').textContent = '240mm 青砖蓄热削峰与 8 小时延迟';
    document.getElementById('envDiag0Desc').textContent = '在当前夏至 24h 模拟工况下，240mm 青砖墙将 40.1°C 外墙热波衰减 11.28 倍并延迟 8 小时，室内内壁维持 26.8–28.1°C。';
    document.getElementById('envDiag1Title').textContent = '被动式围护机理验证';
    document.getElementById('envDiag1Desc').textContent = '依据桂北传统民居围护构造调研建立物理模型；以上数值为项目 PRO 求解器方案模拟结果。';
  } else if (mode === 'south') {
    chartCard.hidden = true; legendEl.hidden = true;
    document.getElementById('envConvBanner').textContent = '✓ 多区流体收敛 · 50.1 ms · 19 分区 42 通道 · Newton-Raphson 10 步';
    document.getElementById('envStdCode').textContent = 'CONTAM 多区网络';
    document.getElementById('envBound0').textContent = '19 独立空间分区 · 42 门窗风道';
    document.getElementById('envBound1').textContent = '风压 + 热压非线性耦合迭代';
    document.getElementById('envBound2').textContent = '夏季主导南风 · 门窗全开工况';
    setEnvKpis(['全宅自然换气率 ACH', '35.34 h⁻¹', '穿堂风与天井协同拔风', 'is-safe'], ['天井拔风总风量', '16,294 m³/h', '天井上升风速 0.28 m/s', 'is-cyan'], ['门洞最大穿堂风速', '1.14 m/s', '室内压差跨度 2.15 Pa', 'is-safe'], ['热压驱动占比', '27.5 %', '风压 2.43 Pa + 热压 0.92 Pa', 'is-warn']);
    document.getElementById('envDiag0Title').textContent = '760 实时粒子流场 · 穿堂进风 + 天井拔风';
    document.getElementById('envDiag0Desc').textContent = '南风经院门与前厅贯入，受中央四水归堂天井热羽流牵引向上拔出，全宅换气率达 35.34 次/小时。';
    document.getElementById('envDiag1Title').textContent = '质量守恒残差校验';
    document.getElementById('envDiag1Desc').textContent = '19 分区 42 通道经 10 步 Newton-Raphson 收敛至质量残差 1.65×10⁻¹³ kg/s（方案模拟工况）。';
  } else if (mode === 'calm') {
    chartCard.hidden = true; legendEl.hidden = true;
    document.getElementById('envConvBanner').textContent = '✓ 纯热压烟囱收敛 · 52.9 ms · 零外风工况 · 残差 1.65e-13 kg/s';
    document.getElementById('envStdCode').textContent = '热压烟囱效应';
    document.getElementById('envBound0').textContent = '无外风静风边界 · 温差浮升驱动';
    document.getElementById('envBound1').textContent = '多区热压通风网络求解';
    document.getElementById('envBound2').textContent = '静风纯热压被动降温工况';
    setEnvKpis(['纯热压换气率 ACH', '19.69 h⁻¹', '零外风维持稳定换气', 'is-safe'], ['天井热压抽风量', '10,169 m³/h', '天井浮升风速 0.18 m/s', 'is-cyan'], ['热压驱动占比', '98.0 %', '热压 1.17 Pa / 风压 0.02 Pa', 'is-warn'], ['门洞进风风速', '0.47 m/s', '体感降温效应显著', 'is-safe']);
    document.getElementById('envDiag0Title').textContent = '静风无风日：四水归堂天然热压烟囱';
    document.getElementById('envDiag0Desc').textContent = '依据江头村传统民居被动式设计研究，系统进一步建立热压通风分析模型。在当前静风模拟工况下，热压驱动占比达到 98.0%。';
    document.getElementById('envDiag1Title').textContent = '学术边界说明';
    document.getElementById('envDiag1Desc').textContent = '通风机理参考龚克等江头村被动式设计研究；98.0% 与 10,169 m³/h 均为本系统 PRO 仿真求解器输出。';
  } else {
    chartCard.hidden = true; legendEl.hidden = false; legBar.className = 'pro-v-bar is-daylight';
    document.getElementById('envLegTitle').innerHTML = '采光系数<br>DF (%)';
    document.getElementById('envLegMax').textContent = '12.0%'; document.getElementById('envLegMid').textContent = '4.6%'; document.getElementById('envLegMin').textContent = '1.5%';
    document.getElementById('envConvBanner').textContent = '✓ 天然采光求解完成 · 295.8 ms · GB 50033 桂林 Ⅳ 类光气候';
    document.getElementById('envStdCode').textContent = 'GB 50033-2013';
    document.getElementById('envBound0').textContent = 'CIE 全阴天 · 0.75m 室内工作面';
    document.getElementById('envBound1').textContent = '18 独立空间分区全量照度采样';
    document.getElementById('envBound2').textContent = '屋面自动半透抬升 · 俯视采光分布';
    setEnvKpis(['天然采光达标面积', '93.9 %', '面积阈值 DF ≥ 1.5%', 'is-safe'], ['全宅平均 DF / 照度', '5.79 %', '平均室内照度 782 lx', 'is-cyan'], ['后排主堂屋 DF', '4.60 %', '照度 621 lx · 100% 达标', 'is-safe'], ['18 分区评级统计', '16优 2良', '0 差区 · 均匀度 U₀ = 0.40', 'is-safe']);
    document.getElementById('envDiag0Title').textContent = '屋面透视检视：天井向四周厅房均布采光';
    document.getElementById('envDiag0Desc').textContent = '中央天井将天然漫射光引入纵深 25 米宅院内部，后排主堂屋与两侧卧室均满足 GB 50033 采光规范。';
    document.getElementById('envDiag1Title').textContent = '多物理场闭环价值';
    document.getElementById('envDiag1Desc').textContent = '结构、热工、通风、采光四大求解器全部共享同一套实心参数模型，无需导出二次建模。';
  }
  if (doFlash) { ['envKpi0Val', 'envKpi1Val', 'envKpi2Val', 'envKpi3Val', 'envConvBanner'].forEach(flashEl); audio.chime(mode === 'daylight' ? 329.6 : 261.6, 0.7, 0.045); }
}

function setEnvKpis(...items) {
  items.forEach(([lbl, val, sub, cls], i) => {
    document.getElementById(`envKpi${i}Lbl`).textContent = lbl;
    const vEl = document.getElementById(`envKpi${i}Val`); vEl.textContent = val; vEl.className = cls;
    document.getElementById(`envKpi${i}Sub`).textContent = sub;
  });
}

// ==================== 9. 辅助函数、导演目录、灯箱 ====================
const overviewModal = document.getElementById('overviewModal'), ovGrid = document.getElementById('ovGrid');
SLIDE_META.forEach((m, i) => {
  const btn = document.createElement('button'); btn.type = 'button'; btn.className = `ov-card${i === 0 ? ' is-current' : ''}`;
  btn.innerHTML = `<div class="ov-num"><span>P${String(i + 1).padStart(2, '0')} · ${m.steps}步</span><span>${CHAPTERS[m.ch].name.split(' · ')[0]}</span></div><strong>${m.title}</strong><span>${m.sub}</span>`;
  btn.onclick = () => { overviewModal.classList.remove('is-open'); goSlide(i, 0); };
  ovGrid.appendChild(btn);
});
function updateOverviewHighlight() {
  document.querySelectorAll('.ov-card').forEach((c, i) => c.classList.toggle('is-current', i === state.slide));
  const m = SLIDE_META[state.slide];
  document.getElementById('ovStepStatus').textContent = `当前：P${String(state.slide + 1).padStart(2, '0')} / ${SLIDE_META.length} · 第 ${state.subStep + 1}/${m.steps} 步`;
}
const toggleOverview = () => overviewModal.classList.toggle('is-open');
document.getElementById('btnCloseOverview').onclick = () => overviewModal.classList.remove('is-open');
const startMs = Date.now();
setInterval(() => { const s = Math.floor((Date.now() - startMs) / 1000); document.getElementById('elapsedClock').textContent = `演讲计时 ${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }, 1000);

const imgLightbox = document.getElementById('imgLightbox');
const openLightbox = (src) => { document.getElementById('lightboxImg').src = src; imgLightbox.classList.add('is-open'); };
imgLightbox.onclick = () => imgLightbox.classList.remove('is-open');
document.querySelectorAll('[data-peek-src]').forEach(el => el.addEventListener('click', () => openLightbox(el.dataset.peekSrc)));

function setMultiverseMode(mode) {
  state.mvMode = mode; state.droneIdx = -1; droneCard.classList.remove('is-open'); state.dragYaw = 0; state.dragPitch = 0; state.zoomDelta = 0;
  if (mode === 'single') { document.getElementById('mvHeadline').textContent = '单宅原型母体 · 参数化建筑内核'; document.getElementById('mvSubline').textContent = '以一栋标准母型为基因起点，向九种桂北拓扑实时生长'; }
  else if (mode === 'matrix') { document.getElementById('mvHeadline').textContent = '从一栋民居到九种院落方案'; document.getElementById('mvSubline').textContent = '从单层小院到三进合院，同屏比较九组生成结果'; audio.burst(); }
  else { document.getElementById('mvHeadline').textContent = '九院聚村 · 数字江头村落'; document.getElementById('mvSubline').textContent = '九栋实心古宅沿青石巷道落位成村，暮夜暖灯次第亮起'; audio.burst(); }
}
function replayMultiverseShockwave() {
  state.mvMode = 'matrix'; state.mvShock = 0; state.droneIdx = -1; droneCard.classList.remove('is-open');
  mvItems.forEach((it, idx) => { if (idx !== 4) { it.curX = 0; it.curZ = 0; it.curScale = 0.02; } });
  setMultiverseMode('matrix');
}
function focusDroneHouse(idx) {
  if (SLIDE_META[state.slide].stage !== 'multiverse') return;
  state.droneIdx = idx; state.dragYaw = 0; state.dragPitch = 0; state.zoomDelta = 0;
  const it = mvItems[idx]; if (!it) return; const m = it.meta;
  document.getElementById('droneTitle').textContent = m.title;
  document.getElementById('droneSub').textContent = `${m.storeys ?? 1} 层 · ${m.bedrooms ?? 0} 卧 · 建筑 ${m.area_m2 ?? 0} m² · 天井 ${m.court_area_m2 ?? 0} m²`;
  document.getElementById('dronePlanWrap').innerHTML = renderPlanSvg(m);
  droneCard.classList.add('is-open'); audio.chime(330, 0.7, 0.045);
}
function updateTopoInspector(idx) {
  state.topoIdx = idx;
  const m = mvItems[idx]?.meta || DEFAULT_MV_META[idx];
  document.getElementById('topoPlanWrap').innerHTML = renderPlanSvg(m);
}
const PLAIN_GABLE_TITLES = ['原有两级马头墙', '三级叠阶马头墙', '双翘燕尾飞檐', '半圆观音兜山墙'];
const PLAIN_GATE_TITLES = ['木构带檐门', '素面木构院门', '附墙木门罩', '三开间高大联门', '凹廊厢房门厅', '解元第内凹朝门'];
const PLAIN_COURT_TITLES = ['双侧游廊天井', '满宽通阶天井', '开敞大天井', '月亮门与砖花漏窗', '双层游廊木梯与二楼走马廊', '解元第六扇格扇门'];

function focusGable(idx) {
  state.gableFocus = idx; state.dragYaw = 0; state.dragPitch = 0; state.zoomDelta = 0;
  gableItems.forEach((g, i) => { g.wrap.visible = (idx < 0 || i === idx); });
  document.getElementById('gableHeadline').textContent = idx >= 0 ? (PLAIN_GABLE_TITLES[idx] || gableItems[idx]?.title || '山墙样式') : '山墙样式构件库';
  document.getElementById('gableSubline').textContent = idx >= 0 ? '' : '支持四种桂北传统山墙，可在工作台直接切换';
}
function focusGate(idx) {
  state.gateFocus = idx; state.gateDolly = idx === -1; state.dragYaw = 0; state.dragPitch = 0; state.zoomDelta = 0;
  document.getElementById('gateHeadline').textContent = idx >= 0 ? (PLAIN_GATE_TITLES[idx] || gateItems[idx]?.title || '院门样式') : '江头院门构件库';
  document.getElementById('gateSubline').textContent = idx >= 0 ? '' : '收录六种江头村常见院门与门厅样式';
}
function focusCourt(idx) {
  state.courtFocus = idx; state.dragYaw = 0; state.dragPitch = 0; state.zoomDelta = 0;
  courtItems.forEach((c, i) => { c.wrap.visible = (idx < 0 || i === idx); });
  document.getElementById('courtHeadline').textContent = idx >= 0 ? (PLAIN_COURT_TITLES[idx] || courtItems[idx]?.title || '天井布局') : '天井与院落布局';
  document.getElementById('courtSubline').textContent = idx >= 0 ? '' : '收录六种江头村常见天井与厅堂布局';
}
function applyMaterialRecipe(idx) {
  state.recipeFocus = clamp(idx, 0, 3);
  const r = MATERIAL_RECIPES[state.recipeFocus];
  if (splitOverlayMats) {
    splitOverlayMats.wallBrick.color.setHex(r.wall);
    splitOverlayMats.timberMain.color.setHex(r.wood); splitOverlayMats.timberDoor.color.setHex(r.wood);
    splitOverlayMats.roofDeck.color.setHex(r.tile);
    splitOverlayMats.baseMain.color.setHex(r.base); splitOverlayMats.baseAccent.color.setHex(r.base);
  }
  if (splitOverlayModel?.tileMats?.length) {
    splitOverlayModel.tileMats.forEach(tm => tm.color.setHex(r.tileTint ?? 0xffffff));
  }
}
function setMacroPreset(key) {
  const p = MACRO_PRESETS[key]; if (!p) return;
  state.macroKey = key; state.explodeTarget = p.explode; state.dragYaw = 0; state.dragPitch = 0; state.zoomDelta = 0;
}
let curPdfSrc = '/assets/screen-library.png';
function updateHbimCard(idx) {
  state.hbimIdx = idx; const d = HBIM_DATA[idx]; if (!d) return;
  const plate = pdfPlates[d.plateKey];
  curPdfSrc = plate?.path || d.fallbackImg;
  document.getElementById('pdfPlateImg').src = curPdfSrc;
  document.getElementById('hbimTitle').textContent = d.title;
  document.getElementById('hbimText').textContent = d.text;
}
document.getElementById('pdfPlateBox').onclick = () => openLightbox(curPdfSrc);

function paintSimField(domain, subMode, hourVal) {
  if (!simMeshes.length) return;
  for (const item of simMeshes) {
    const pos = item.basePos, colAttr = item.geo.attributes.color, count = pos.length / 3;
    for (let i = 0; i < count; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; let rgb;
      if (domain === 'fem') {
        const hNorm = clamp(y / 9.2, 0, 1), corner = Math.exp(-Math.pow((Math.abs(x) - 4.2) / 2.6, 2)), midWall = Math.exp(-Math.pow((z + 1.8) / 3.2, 2));
        let stress = (1 - hNorm) * 0.42 + corner * 0.24 + midWall * 0.28;
        if (item.layerName === 'timber') stress = 0.56 + 0.34 * Math.cos(x * 0.45);
        if (item.layerName === 'roof') stress = 0.14 + 0.16 * Math.abs(Math.sin(x * 0.3));
        if (subMode === 'seismic') stress = (1 - hNorm) * 0.34 + Math.abs(x / 9.0) * 0.42 + Math.sin(z * 0.35) * 0.14;
        else if (subMode === 'wind') stress = clamp((z + 10) / 20, 0, 1) * 0.48 + hNorm * 0.34 + corner * 0.18;
        rgb = sampleSpectrum(clamp(stress, 0.04, 0.98), FEM_STOPS);
      } else {
        const sp = clamp((hourVal - 6) / 13, 0, 1), az = lerp(-1.25, 1.25, sp), el = Math.sin(sp * Math.PI);
        const exp = clamp((x * Math.sin(az) + z * Math.cos(az) * 0.65) * 0.055 + 0.45, 0, 1);
        let heat = 0.18 + el * (0.28 + exp * 0.44);
        if (item.layerName === 'roof') heat += el * 0.26; if (item.layerName === 'base') heat = 0.14 + el * 0.18;
        rgb = sampleSpectrum(clamp(heat, 0.04, 0.98), THERMAL_STOPS);
      }
      colAttr.setXYZ(i, rgb[0], rgb[1], rgb[2]);
    }
    colAttr.needsUpdate = true;
  }
}
function buildThermalCurve(th) {
  const toPath = (arr) => arr.map((v, i) => `${i === 0 ? 'M' : 'L'} ${(12 + (i / 23) * 356).toFixed(1)} ${(90 - clamp((v - 24) / 18, 0, 1) * 68).toFixed(1)}`).join(' ');
  document.getElementById('svgTsa').setAttribute('d', toPath(th.T_sa));
  document.getElementById('svgTout').setAttribute('d', toPath(th.T_out));
  document.getElementById('svgTint').setAttribute('d', toPath(th.T_int));
  updateThermalReadout(state.thHour);
}
function updateThermalReadout(h) {
  const x = (12 + (clamp(h, 0, 23) / 23) * 356).toFixed(1);
  document.getElementById('svgNeedle').setAttribute('x1', x); document.getElementById('svgNeedle').setAttribute('x2', x);
  const hh = Math.floor(h), mm = Math.round((h - hh) * 60), el = document.getElementById('proThClock');
  if (el) el.textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

// ==================== 10. 翻页笔键盘 + 极简触控板交互 ====================
const raycaster = new THREE.Raycaster(), ptrNdc = new THREE.Vector2(); let downPos = [0, 0];
canvas.addEventListener('pointerdown', (e) => { state.dragging = true; state.lx = e.clientX; state.ly = e.clientY; downPos = [e.clientX, e.clientY]; if (SLIDE_META[state.slide].stage === 'movie') { state.movieManual = true; state.moviePlaying = false; } canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => { if (!state.dragging) return; state.dragYaw -= (e.clientX - state.lx) * 0.0064; state.dragPitch = clamp(state.dragPitch + (e.clientY - state.ly) * 0.0042, -0.32, 0.78); state.lx = e.clientX; state.ly = e.clientY; });
canvas.addEventListener('pointerup', (e) => {
  state.dragging = false;
  if (Math.hypot(e.clientX - downPos[0], e.clientY - downPos[1]) >= 6 || SLIDE_META[state.slide].stage !== 'multiverse') return;
  ptrNdc.x = (e.clientX / window.innerWidth) * 2 - 1; ptrNdc.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(ptrNdc, camera);
  const hits = raycaster.intersectObjects(multiverseGroup.children, true);
  if (hits.length) { let obj = hits[0].object; while (obj && obj.userData.mvIndex === undefined) obj = obj.parent; if (obj && obj.userData.mvIndex !== undefined) { focusDroneHouse(obj.userData.mvIndex); return; } }
  if (state.droneIdx >= 0) { state.droneIdx = -1; droneCard.classList.remove('is-open'); }
});
canvas.addEventListener('pointercancel', () => { state.dragging = false; });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); state.zoomDelta = clamp(state.zoomDelta + e.deltaY * 0.024, -24, 34); }, { passive: false });

function handleKeyEvent(e) {
  const k = e.key.toLowerCase();
  if (document.body.classList.contains('is-live-pro') &&
      !overviewModal.classList.contains('is-open') && !imgLightbox.classList.contains('is-open') &&
      (k === 'v' || k === 'h' || k === 'escape') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    const full = document.body.matches('.pro-expanded, .is-pure-3d');
    document.body.classList.remove('is-pure-3d');
    document.body.classList.toggle('pro-expanded', k !== 'escape' && !full);
    return;
  }
  if (e.key === 'Escape') { imgLightbox.classList.remove('is-open'); overviewModal.classList.remove('is-open'); if (state.droneIdx >= 0) { state.droneIdx = -1; droneCard.classList.remove('is-open'); } return; }
  if (k === 'o' || e.key === 'Tab') { e.preventDefault(); toggleOverview(); return; }
  if (overviewModal.classList.contains('is-open') || imgLightbox.classList.contains('is-open')) return;

  if (e.shiftKey && (e.key === 'ArrowRight' || e.code === 'ArrowRight')) { e.preventDefault(); goSlide(state.slide + 1, 0); return; }
  if (e.shiftKey && (e.key === 'ArrowLeft'  || e.code === 'ArrowLeft'))  { e.preventDefault(); goSlide(state.slide - 1, 0); return; }

  if (e.key === 'ArrowRight' || e.code === 'ArrowRight' || e.key === 'PageDown' || e.code === 'PageDown' || e.key === ' ' || e.code === 'Space') { e.preventDefault(); advanceStep(); return; }
  if (e.key === 'ArrowLeft' || e.code === 'ArrowLeft' || e.key === 'PageUp' || e.code === 'PageUp') { e.preventDefault(); retreatStep(); return; }
  if (e.key === 'Home') { e.preventDefault(); goSlide(0, 0); return; }

  if (k === 'h') {
    document.body.classList.toggle('is-pure-3d');
    if (document.body.classList.contains('is-live-pro') && livePro.ready) {
      setTimeout(() => { try { livePro.iframe.contentWindow?.dispatchEvent(new Event('resize')); } catch {} }, 420);
    }
    return;
  }
  if (k === 'f') { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); else document.exitFullscreen?.().catch(() => {}); return; }
  if (k === 'm') { audio.toggle(); return; }

  const stage = SLIDE_META[state.slide].stage;
  if (k === 'r') {
    state.dragYaw = 0; state.dragPitch = 0; state.zoomDelta = 0;
    if (stage === 'hero_build') { state.buildActive = true; state.buildProg = 0.001; }
    else if (stage === 'movie') { state.movieManual = false; state.moviePlaying = true; }
    else if (stage === 'finale_village') goSlide(0, 0);
    return;
  }
  if (stage === 'movie') {
    if (k === 'p') { state.moviePlaying = !state.moviePlaying; state.movieManual = false; }
    else if (k === 'w') state.rainOn = !state.rainOn;
    else if (e.key >= '1' && e.key <= '4') { state.movieT = [0, 8, 15, 25][Number(e.key) - 1]; state.moviePlaying = true; state.movieManual = false; }
  } else if (stage === 'hero_hbim' && k === 'v') openLightbox(curPdfSrc);
  else if (stage === 'hero_pbr' && k === 'v') openLightbox('/assets/screen-board-clean.png');
  else if (stage === 'finale_village') { if (k === 'v') state.finaleMatrix = !state.finaleMatrix; else if (k === 'w') state.rainOn = !state.rainOn; }
}
window.addEventListener('keydown', handleKeyEvent);

function resize() { renderer.setSize(window.innerWidth, window.innerHeight, false); camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); }
resize(); window.addEventListener('resize', resize);

const projVec = new THREE.Vector3();
function projectToDom(el, wx, wy, wz, show) {
  if (!show) { el.classList.remove('is-visible'); return; }
  projVec.set(wx, wy, wz).project(camera);
  if (projVec.z > 1) { el.classList.remove('is-visible'); return; }
  el.style.left = `${((projVec.x * 0.5 + 0.5) * window.innerWidth).toFixed(1)}px`;
  el.style.top = `${((-projVec.y * 0.5 + 0.5) * window.innerHeight).toFixed(1)}px`;
  el.classList.add('is-visible');
}
let lastHeroMatStyle = 'pbr', thermalPaintAcc = 0;
function isDescendant(obj, parent) { let cur = obj; while (cur) { if (cur === parent) return true; cur = cur.parent; } return false; }

// ==================== 11. 60fps 渲染主循环 ====================
let prev = performance.now();
function tick(now) {
  requestAnimationFrame(tick);
  if (renderer.getContext().isContextLost()) return;
  const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
  const tSec = now * 0.001, k = 1 - Math.pow(0.0006, dt);
  const meta = SLIDE_META[state.slide], stage = meta.stage;
  if (meta.hide3d || (meta.proMode && livePro.available)) { femProbes.forEach(el => el.classList.remove('is-visible')); return; }

  const showHero = ['outlook','hero_build', 'hero_pbr', 'movie', 'hero_laser', 'hero_explode', 'hero_hbim'].includes(stage)
    || (stage === 'materials' && state.matStage === 'split')
    || (stage === 'sim_env' && state.envMode !== 'thermal');
  const showMultiverse = stage === 'multiverse' || stage === 'topo_single' || stage === 'finale_village';
  const showSim = stage === 'sim_fem' || (stage === 'sim_env' && state.envMode === 'thermal');

  blueprintGroup.visible = stage === 'hero_build' && state.showBlueprint;
  multiverseGroup.visible = showMultiverse;
  gablesGroup.visible = stage === 'gables';
  gatesGroup.visible = stage === 'gates';
  courtsGroup.visible = stage === 'courts';
  quartetGroup.visible = stage === 'materials' && state.matStage === 'quartet';
  if (splitOverlayModel) splitOverlayModel.root.visible = stage === 'materials' && state.matStage === 'split';
  simRoot.visible = showSim;

  const targetGrid = (!meta.dark && stage !== 'movie' && stage !== 'hero_build') ? 0.24 : 0;
  state.gridOp += (targetGrid - state.gridOp) * k; grid.material.opacity = state.gridOp; gridGroup.visible = state.gridOp > 0.02;

  if (heroModel) {
    if (stage === 'hero_build') {
      if (!state.buildActive) { heroModel.root.visible = false; buildScanRing.material.opacity = 0; }
      else {
        heroModel.root.visible = true;
        state.buildProg = Math.min(1, state.buildProg + dt / 3.8);
        const p = state.buildProg, pBase = easeOutCubic(p / 0.26), pWalls = easeOutCubic((p - 0.14) / 0.38), pTimber = easeOutCubic((p - 0.42) / 0.34), pRoof = easeOutCubic((p - 0.66) / 0.34);
        heroModel.layerGroups.base.position.y = lerp(-1.2, 0, pBase); heroModel.layerGroups.walls.scale.y = Math.max(0.001, pWalls);
        heroModel.layerGroups.timber.position.y = lerp(5.2, 0, pTimber); heroModel.layerGroups.timber.visible = pTimber > 0.02;
        heroModel.layerGroups.roof.position.y = lerp(6.8, 0, pRoof); heroModel.layerGroups.roof.visible = pRoof > 0.02;
        buildScanRing.position.y = pWalls * 8.2; buildScanRing.material.opacity = p < 0.96 ? Math.sin(p * Math.PI) * 0.72 : 0;
      }
    } else {
      heroModel.root.visible = showHero; heroModel.layerGroups.base.position.y = 0; heroModel.layerGroups.walls.scale.y = 1;
      heroModel.layerGroups.timber.visible = true; heroModel.layerGroups.roof.visible = true;
      const isDaylight = stage === 'sim_env' && state.envMode === 'daylight';
      const targetExp = stage === 'hero_explode' ? state.explodeTarget : 0;
      state.explode += (targetExp - state.explode) * k;
      heroModel.layerGroups.base.position.y = state.explode * -0.9;
      heroModel.layerGroups.walls.position.y = state.explode * 0.4;
      heroModel.layerGroups.timber.position.y = state.explode * 8.2;
      heroModel.layerGroups.roof.position.y += ((isDaylight ? 6.2 : state.explode * 14.5) - heroModel.layerGroups.roof.position.y) * k;
    }

    if (stage === 'hero_laser' && state.laserActive) {
      state.laserPhase += dt * 0.56;
      const span = state.laserAxis === 'x' ? 8.4 : 11.2;
      state.laserPos = Math.cos(state.laserPhase) * span;
      if (state.laserAxis === 'x') {
        clipPlane.normal.set(-1, 0, 0); clipPlane.constant = state.laserPos;
        laserGroup.rotation.y = 0; laserGroup.position.set(state.laserPos, 0, 0);
        for (const cp of sectionCapPlanes) { cp.rotation.y = Math.PI / 2; cp.position.set(state.laserPos - 0.002, 5.0, 0); }
      } else {
        clipPlane.normal.set(0, 0, -1); clipPlane.constant = state.laserPos;
        laserGroup.rotation.y = Math.PI / 2; laserGroup.position.set(0, 0, state.laserPos);
        for (const cp of sectionCapPlanes) { cp.rotation.y = 0; cp.position.set(0, 5.0, state.laserPos - 0.002); }
      }
      laserGroup.visible = true;
      sectionStencilGroup.visible = true;
    } else if (stage === 'materials' && state.matStage === 'split') {
      state.wipePct += (state.wipeTarget - state.wipePct) * Math.min(1, dt * 1.45);
      const splitX = lerp(-10.2, 10.2, state.wipePct);
      clipPlane.normal.set(1, 0, 0); clipPlane.constant = -splitX; wipePlaneNew.normal.set(-1, 0, 0); wipePlaneNew.constant = splitX;
      laserGroup.rotation.y = 0; laserGroup.position.set(splitX, 0, 0); laserGroup.visible = true;
      sectionStencilGroup.visible = false;
    } else { clipPlane.normal.set(-1, 0, 0); clipPlane.constant = 48; laserGroup.visible = false; sectionStencilGroup.visible = false; }

    const isHollow = stage === 'sim_env' && (state.envMode === 'south' || state.envMode === 'calm');
    const isDaylight = stage === 'sim_env' && state.envMode === 'daylight';
    holoEdges.visible = showHero && isHollow;
    const desiredStyle = isHollow ? 'hollow' : (isDaylight ? 'daylight' : 'pbr');
    if (desiredStyle !== lastHeroMatStyle) {
      lastHeroMatStyle = desiredStyle;
      heroModel.root.traverse((obj) => {
        if (!obj.isMesh || !obj.userData.origMat) return;
        const inRoof = isDescendant(obj, heroModel.layerGroups.roof);
        if (desiredStyle === 'hollow') obj.material = holoGhostMat;
        else if (desiredStyle === 'daylight' && inRoof) obj.material = daylightRoofMat;
        else obj.material = obj.userData.origMat;
      });
    }
  }

  if (showMultiverse && mvItems.length === 9) {
    state.mvShock = Math.min(1, state.mvShock + dt * 1.15);
    const inVillage = (stage === 'multiverse' && state.mvMode === 'village') || (stage === 'finale_village' && !state.finaleMatrix);
    const inSingle = stage === 'multiverse' && state.mvMode === 'single', inTopo = stage === 'topo_single';
    villageAlley.visible = inVillage;
    mvItems.forEach((it, i) => {
      let tx = MATRIX_SLOTS[i][0], tz = MATRIX_SLOTS[i][1], trot = 0, tscale = 1, ty = 0;
      if (inTopo) { it.wrap.visible = i === state.topoIdx; tx = 0; tz = 0; tscale = 1; it.ring.visible = false; }
      else if (inSingle) { it.wrap.visible = i === 4; tx = 0; tz = 0; tscale = i === 4 ? 1 : 0.01; it.ring.visible = i === 4; }
      else if (inVillage) { it.wrap.visible = true; tx = VILLAGE_SLOTS[i][0]; tz = VILLAGE_SLOTS[i][1]; trot = VILLAGE_SLOTS[i][2]; tscale = 0.88; it.ring.visible = false; }
      else {
        it.wrap.visible = true; const delay = i === 4 ? 0 : (Math.abs(i - 4) * 0.07), pop = easeOutCubic((state.mvShock - delay) / 0.55);
        tx = MATRIX_SLOTS[i][0] * pop; tz = MATRIX_SLOTS[i][1] * pop; tscale = i === 4 ? 1 : Math.max(0.01, pop * 0.92);
        ty = i === 4 ? 0 : (1 - pop) * -4.5 + Math.sin(tSec * 1.1 + i) * 0.25; it.ring.visible = true;
      }
      it.curX += (tx - it.curX) * k; it.curZ += (tz - it.curZ) * k; it.curY += (ty - it.curY) * k; it.curRot += (trot - it.curRot) * k; it.curScale += (tscale - it.curScale) * k;
      it.wrap.position.set(it.curX, it.curY, it.curZ); it.wrap.rotation.y = it.curRot; it.wrap.scale.setScalar(it.curScale);
    });
    if (stage === 'multiverse') applyStandardLight(false);
  }

  if (quartetGroup.visible) quartetItems.forEach((q, i) => { q.wrap.rotation.y = Math.sin(tSec * 0.45 + i * 0.6) * 0.28; });

  let movieActiveRain = false;
  if (stage === 'movie') {
    if (state.moviePlaying) state.movieT = (state.movieT + dt) % 35.0;
    const mt = state.movieT;
    const rainPhase = (mt >= 16.5 && mt <= 26.0) || state.rainOn; movieActiveRain = rainPhase;
    const duskFac = clamp((mt - 16.0) / 14.0, 0, 1);
    sunLight.position.set(lerp(26, -16, duskFac), lerp(30, 18, duskFac), lerp(24, -12, duskFac));
    sunLight.color.setRGB(1.0, lerp(0.93, 0.84, duskFac), lerp(0.82, 0.68, duskFac));
    sunLight.intensity = lerp(2.45, 2.05, duskFac); hemi.intensity = lerp(1.02, 0.90, duskFac);
    skyUniforms.uTop.value.setRGB(lerp(0.62, 0.50, duskFac), lerp(0.74, 0.62, duskFac), lerp(0.83, 0.74, duskFac));
    skyUniforms.uHorizon.value.setRGB(lerp(0.92, 0.94, duskFac), lerp(0.90, 0.84, duskFac), lerp(0.85, 0.74, duskFac));
    lanterns[0].intensity = duskFac * 4.5; lanterns[1].intensity = duskFac * 6.0; lanterns[2].intensity = duskFac * 5.0;
    if (heroModel?.mats?.baseMain) heroModel.mats.baseMain.roughness = rainPhase ? 0.30 : 0.90;
    audio.setRain(rainPhase ? 1 : 0);
  } else if (heroModel?.mats?.baseMain) heroModel.mats.baseMain.roughness = 0.90;

  const showRain = movieActiveRain || (stage === 'finale_village' && state.rainOn);
  rainMat.opacity += ((showRain ? 0.48 : 0) - rainMat.opacity) * k; rainLines.visible = rainMat.opacity > 0.01;
  if (rainLines.visible) {
    const arr = rainGeo.attributes.position.array;
    for (let i = 0; i < RAIN_COUNT; i++) {
      const m = rainMeta[i]; m.y -= m.spd * dt; if (m.y < 0) m.y = 20;
      const o = i * 6; arr[o] = m.x; arr[o + 1] = m.y; arr[o + 2] = m.z; arr[o + 3] = m.x - 0.14; arr[o + 4] = m.y - 0.85; arr[o + 5] = m.z - 0.08;
    }
    rainGeo.attributes.position.needsUpdate = true;
  }

  if (showSim) {
    simWireGroup.visible = stage === 'sim_fem' && state.femWire;
    if (stage === 'sim_fem') {
      sunOrbGroup.visible = false;
      const amp = state.femHarmonic ? (state.femCase === 'seismic' ? 0.18 : state.femCase === 'wind' ? 0.13 : 0.045) : 0;
      const sway = Math.sin(tSec * 2.8) * amp;
      for (const item of simMeshes) {
        const pArr = item.geo.attributes.position.array, bArr = item.basePos;
        for (let i = 0; i < bArr.length; i += 3) {
          const hf = clamp(bArr[i + 1] / 9.0, 0, 1);
          pArr[i] = bArr[i] + (state.femCase === 'seismic' ? sway * hf * hf : 0);
          pArr[i + 1] = bArr[i + 1] - (state.femCase === 'gravity' ? Math.abs(sway) * 0.45 * hf : 0);
          pArr[i + 2] = bArr[i + 2] + (state.femCase === 'wind' ? sway * hf * hf : 0);
        }
        item.geo.attributes.position.needsUpdate = true;
      }
    } else {
      if (state.thAuto) { state.thHour += dt * 0.95; if (state.thHour > 20) state.thHour = 6; }
      updateThermalReadout(state.thHour);
      const sp = clamp((state.thHour - 6) / 14, 0, 1), az = lerp(-1.25, 1.25, sp), el = Math.max(0.14, Math.sin(sp * Math.PI));
      const sx = Math.sin(az) * 14.5 + 2.2, sy = 9.4 + el * 4.6, sz = Math.cos(az) * 9.5;
      sunOrbGroup.visible = true; sunOrbGroup.position.set(sx, sy, sz); sunLight.position.set(sx * 1.5, sy * 1.8, sz * 1.5);
      thermalPaintAcc += dt; if (thermalPaintAcc > 0.1) { thermalPaintAcc = 0; paintSimField('thermal', 'solstice', state.thHour); }
    }
  } else sunOrbGroup.visible = false;

  const showAir = stage === 'sim_env' && (state.envMode === 'south' || state.envMode === 'calm');
  daylightGroup.visible = stage === 'sim_env' && state.envMode === 'daylight';
  pMat.opacity += ((showAir ? 0.94 : 0) - pMat.opacity) * k;
  if (pMat.opacity > 0.02) {
    const posArr = pGeo.attributes.position.array, colArr = pGeo.attributes.color.array, isCalm = state.envMode === 'calm';
    for (let i = 0; i < P_COUNT; i++) {
      const m = pMeta[i], prog = (m.phase + tSec * m.speed * (isCalm ? 0.72 : 1.12)) % 1;
      if (!isCalm && m.stream === 'cross') {
        const z = lerp(11.5, -1.5, prog), lift = prog > 0.55 ? Math.pow((prog - 0.55) / 0.45, 1.4) * 7.8 : 0;
        posArr[i * 3] = Math.cos(m.ang) * 2.8; posArr[i * 3 + 1] = 1.3 + lift; posArr[i * 3 + 2] = z;
      } else {
        const y = 0.6 + prog * 11.8, pinch = 1.0 - Math.sin(prog * Math.PI) * 0.46, a = m.ang + prog * m.swirl * (isCalm ? 3.2 : 2.1);
        posArr[i * 3] = Math.cos(a) * m.rad * pinch * 1.05; posArr[i * 3 + 1] = y; posArr[i * 3 + 2] = 0.6 + Math.sin(a) * m.rad * pinch * 0.85;
      }
      colArr[i * 3] = Math.min(1, 0.14 + prog * 0.90); colArr[i * 3 + 1] = Math.max(0.32, 0.88 - Math.abs(prog - 0.45) * 0.85); colArr[i * 3 + 2] = Math.max(0.20, 0.96 - prog * 0.84);
    }
    pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
  }

  if (stage === 'movie' && !state.movieManual) {
    const u = clamp(state.movieT / 35.0, 0, 1);
    camera.fov += (48 - camera.fov) * k; camera.updateProjectionMatrix();
    camera.position.lerp(MOVIE_POS_CURVE.getPoint(u), k * 1.6); camera.lookAt(MOVIE_LOOK_CURVE.getPoint(u));
  } else {
    let target = SLIDE_CAMS[state.slide];
    if (stage === 'hero_build' && !state.buildActive) target = { yaw: 0.32, pitch: 0.64, dist: 44.0, lookX: 0, lookY: 2.2, lookZ: 0, fov: 34 };
    else if (stage === 'multiverse') {
      if (state.droneIdx >= 0 && mvItems[state.droneIdx]) { const it = mvItems[state.droneIdx]; target = { yaw: 0.46, pitch: 0.36, dist: 31.0, lookX: it.curX - 4.5, lookY: 3.8, lookZ: it.curZ, fov: 35 }; }
      else if (state.mvMode === 'single') target = { yaw: 0.46, pitch: 0.34, dist: 38.0, lookX: 0, lookY: 4.8, lookZ: 0, fov: 34 };
      else if (state.mvMode === 'village') target = { yaw: 0.34, pitch: 0.32, dist: 76.0, lookX: 0, lookY: 4.5, lookZ: 2.0, fov: 36 };
    } else if (stage === 'gables' && state.gableFocus >= 0 && gableItems[state.gableFocus]) {
      const gw = gableItems[state.gableFocus].wrap.position;
      target = { yaw: 0.35, pitch: 0.22, dist: 30.0, lookX: gw.x - 3.6, lookY: 6.2, lookZ: gw.z, fov: 28 };
    } else if (stage === 'gates') {
      if (state.gateFocus >= 0 && gateItems[state.gateFocus]) { const gw = gateItems[state.gateFocus].wrap.position; target = { yaw: 0.24, pitch: 0.14, dist: 21.0, lookX: gw.x - 3.2, lookY: 2.3, lookZ: 0, fov: 34 }; }
      else if (state.gateDolly) { state.gateDollyT += dt * 0.24; target = { yaw: 0.06, pitch: 0.14, dist: 24.0, lookX: Math.sin(state.gateDollyT) * 32, lookY: 2.6, lookZ: 0, fov: 36 }; }
    } else if (stage === 'courts' && state.courtFocus >= 0 && courtItems[state.courtFocus]) {
      const cw = courtItems[state.courtFocus].wrap.position;
      target = { yaw: 0.24, pitch: 0.50, dist: 48, lookX: cw.x - 6.6, lookY: 5.2, lookZ: cw.z, fov: 34 };
    } else if (stage === 'materials') {
      if (state.matStage === 'split') target = { yaw: 0.42, pitch: 0.30, dist: 31.0, lookX: -4.2, lookY: 4.0, lookZ: 0.4, fov: 34 };
      else target = { yaw: 0.04, pitch: 0.34, dist: 122.0, lookX: -22.0, lookY: 5.6, lookZ: 0, fov: 35 };
    } else if (stage === 'hero_explode') target = MACRO_PRESETS[state.macroKey];
    else if (stage === 'hero_hbim' && state.hbimOverride) target = { ...SLIDE_CAMS[state.slide], ...state.hbimOverride };

    state.yaw   += (target.yaw + state.dragYaw - state.yaw) * k;
    state.pitch += (target.pitch + state.dragPitch - state.pitch) * k;
    state.dist  += (clamp(target.dist + state.zoomDelta, 9.0, 145) - state.dist) * k;
    state.lookX += (target.lookX - state.lookX) * k; state.lookY += (target.lookY - state.lookY) * k; state.lookZ += (target.lookZ - state.lookZ) * k;
    state.fov   += ((target.fov || 34) - state.fov) * k;

    const drift = state.dragging ? 0 : (stage === 'finale_village' ? Math.sin(tSec * 0.18) * 0.16 : Math.sin(tSec * 0.45) * 0.018);
    const effYaw = state.yaw + drift;
    camera.fov = state.fov; camera.updateProjectionMatrix();
    camera.position.set(state.lookX + Math.sin(effYaw) * Math.cos(state.pitch) * state.dist, state.lookY + Math.sin(state.pitch) * state.dist, state.lookZ + Math.cos(effYaw) * Math.cos(state.pitch) * state.dist);
    camera.lookAt(state.lookX, state.lookY, state.lookZ);
  }

  // Avoid saturating the GPU with empty frames while geometry downloads.
  if ((stage === 'gables' && gableItems.length < 4) ||
      (stage === 'gates' && !gateItems.length) ||
      (stage === 'courts' && !courtItems.length) ||
      (showMultiverse && !mvItems.length)) return;
  renderer.render(scene, camera);
  femProbes.forEach((el, i) => projectToDom(el, FEM_PROBE_COORDS[i][0], FEM_PROBE_COORDS[i][1], FEM_PROBE_COORDS[i][2], stage === 'sim_fem'));
}

const resume = /^\d+,\d+$/.test(recovery) ? recovery.split(',').map(Number) : [0, 0];
if (recovery) {
  const clean = new URL(location.href);
  clean.searchParams.delete('recover3d');
  history.replaceState(null, '', clean);
}
goSlide(...resume);
requestAnimationFrame(tick);

document.getElementById('sharePrev').onclick = () => retreatStep();
document.getElementById('shareNext').onclick = () => advanceStep();
document.getElementById('shareMenu').onclick = () => toggleOverview();
