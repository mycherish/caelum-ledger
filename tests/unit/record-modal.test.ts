// @vitest-environment node
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const read = (path: string) => readFileSync(resolve(ROOT, path), 'utf8')
const styleOf = (source: string) => source.slice(source.indexOf('<style'), source.lastIndexOf('</style>'))

const sheet = read('src/components/BottomSheet.vue')
const sheetStyle = styleOf(sheet)
const fields = read('src/components/RecordFormFields.vue')
const fieldsStyle = styleOf(fields)
const record = read('src/components/RecordSheet.vue')
const numberPad = read('src/components/NumberPad.vue')
const numberPadStyle = styleOf(numberPad)
const componentsCss = read('src/styles/components.css')

describe('记账 Modal 容器契约（1.4.4a）', () => {
  it('Teleport 到 body：脱离账本滚动容器，避免 iOS top-layer 命中偏移', () => {
    expect(sheet).toContain('Teleport to="body"')
    expect(sheet).not.toContain('cl-sheet-grab')
    expect(sheet).not.toContain('onDragStart')
    expect(sheet).not.toContain('pointerdown')
  });

  it('移动端近全屏 Modal：保留安全区、左右 12px、30px 圆角、模态阴影', () => {
    expect(sheetStyle).toMatch(/\.cl-sheet\s*\{[^}]*position:\s*fixed/);
    expect(sheetStyle).toMatch(/\.cl-sheet\s*\{[^}]*top:\s*calc\(var\(--cl-safe-top\)/);
    expect(sheetStyle).toMatch(/\.cl-sheet\s*\{[^}]*bottom:\s*calc\(var\(--cl-safe-bottom\)/);
    expect(sheetStyle).toMatch(/\.cl-sheet\s*\{[^}]*left:\s*var\(--cl-space-3\)/);
    expect(sheetStyle).toMatch(/\.cl-sheet\s*\{[^}]*right:\s*var\(--cl-space-3\)/);
    expect(sheetStyle).toMatch(/\.cl-sheet\s*\{[^}]*border-radius:\s*var\(--cl-radius-sheet\)/);
    expect(sheetStyle).toMatch(/\.cl-sheet\s*\{[^}]*box-shadow:\s*var\(--cl-shadow-modal\)/);
    expect(sheetStyle).toMatch(/\.cl-sheet\s*\{[^}]*overflow:\s*hidden/);
  });

  it('桌面端居中：≥640px 媒体查询内 max-width / max-height / margin auto', () => {
    expect(sheetStyle).toContain('@media (min-width: 640px)');
    const desktop = sheetStyle.slice(sheetStyle.indexOf('@media (min-width: 640px)'));
    expect(desktop).toMatch(/\.cl-sheet\s*\{[^}]*width:\s*min\(/);
    expect(desktop).toMatch(/\.cl-sheet\s*\{[^}]*height:\s*min\(/);
    expect(desktop).toMatch(/\.cl-sheet\s*\{[^}]*margin:\s*auto/);
  });

  it('进出场只用透明度，不给 dialog 加 transform/will-change 合成层', () => {
    expect(sheetStyle).not.toContain('will-change');
    const inKeyframes = sheetStyle.slice(sheetStyle.indexOf('@keyframes cl-sheet-in'), sheetStyle.indexOf('@keyframes cl-sheet-backdrop-in'));
    expect(inKeyframes).not.toContain('transform');
  });

  it('header/footer 固定、body 独立滚动（分类可滚到底，不被键盘挡住）', () => {
    expect(sheetStyle).toMatch(/\.cl-sheet-panel\s*\{[^}]*flex-direction:\s*column/);
    expect(sheetStyle).toMatch(/\.cl-sheet-body\s*\{[^}]*flex:\s*1 1 auto/);
    expect(sheetStyle).toMatch(/\.cl-sheet-body\s*\{[^}]*min-height:\s*0/);
    expect(sheetStyle).toMatch(/\.cl-sheet-body\s*\{[^}]*overflow-y:\s*auto/);
    expect(sheetStyle).toContain('-webkit-overflow-scrolling: touch');
    expect(sheetStyle).toMatch(/\.cl-sheet-head\s*\{[^}]*flex:\s*none/);
    expect(sheetStyle).toMatch(/\.cl-sheet-foot\s*\{[^}]*flex:\s*none/);
  });

  it('header / footer 用发丝线与滚动 body 分层，body 里子项不被压扁（1.4.4c）', () => {
    expect(sheetStyle).toMatch(/\.cl-sheet-head\s*\{[^}]*border-block-end:\s*var\(--cl-hairline\) solid var\(--cl-line\)/);
    expect(sheetStyle).toMatch(/\.cl-sheet-foot\s*\{[^}]*border-block-start:\s*var\(--cl-hairline\) solid var\(--cl-line\)/);
    expect(sheetStyle).toMatch(/\.cl-sheet-head\s*\{[^}]*background:\s*var\(--cl-bg\)/);
    expect(sheetStyle).toMatch(/\.cl-sheet-foot\s*\{[^}]*background:\s*var\(--cl-bg\)/);
    expect(sheetStyle).toMatch(/\.cl-sheet-body\s*\{[^}]*display:\s*flex/);
    expect(sheetStyle).toMatch(/\.cl-sheet-body\s*\{[^}]*flex-direction:\s*column/);
    expect(sheetStyle).toMatch(/\.cl-sheet-body > \*\s*\{[^}]*flex:\s*0 0 auto/);
  });

  it('取消 / 删除文字左右对称，保存按钮用 17pt CTA 字阶（1.4.4c）', () => {
    expect(sheetStyle).toMatch(/\.cl-sheet-cancel\s*\{[^}]*justify-self:\s*start/);
    expect(record).toMatch(/\.cl-sheet-delete\s*\{[^}]*justify-content:\s*flex-end/);
    expect(record).toMatch(/\.cl-save-button\s*\{[^}]*font-size:\s*var\(--cl-fs-headline\)/);
  });

  it('禁用主按钮是灰面灰字，不再是半透明品牌绿（1.4.4c）', () => {
    const block = componentsCss.slice(componentsCss.indexOf('.cl-button--primary:disabled'));
    expect(block).toMatch(/background:\s*var\(--cl-fill-1\)/);
    expect(block).toMatch(/color:\s*var\(--cl-text-4\)/);
    expect(block).toMatch(/opacity:\s*1/);
  });

  it('软键盘：Modal 底边上移到 --cl-sheet-kb，高度由 top/bottom 决定', () => {
    expect(sheetStyle).toMatch(/\.cl-sheet--keyboard\s*\{[^}]*bottom:\s*calc\(var\(--cl-safe-bottom\)[^;]*--cl-sheet-kb/);
    expect(sheet).toContain("--cl-sheet-kb")
    expect(record).toContain(':keyboard-inset="keyboardInset"')
  });
  it('软键盘平移可视视口：Sheet 顶边同步 offsetTop，取消按钮保持 44×44 命中区', () => {
    const cancelBlock = sheetStyle.slice(sheetStyle.indexOf('.cl-sheet-cancel'), sheetStyle.indexOf('.cl-sheet-cancel:active'));
    expect(cancelBlock).toMatch(/min-width:\s*var\(--cl-hit-min\)/);
    expect(cancelBlock).toMatch(/min-height:\s*var\(--cl-hit-min\)/);
    expect(record).toContain(':keyboard-offset-top="keyboardOffsetTop"');
    expect(sheetStyle).toMatch(/\.cl-sheet--keyboard\s*\{[^}]*top:\s*calc\(var\(--cl-safe-top\)[^;]*--cl-sheet-vv-top/);
    expect(sheet).toContain('keyboardOffsetTop?: number');
    expect(record).toContain('keyboardOffsetTop');
  });

  it('分类默认一行 4 个、展开按钮 44 高，按打开时的真实账单排名', () => {
    expect(fields).toContain('CATEGORY_PREVIEW_COUNT = 4');
    expect(fields).toContain("'展开全部'");
    expect(fields).toContain(':aria-expanded="categoriesExpanded"');
    expect(fieldsStyle).toMatch(/\.cl-cat-grid\s*\{[^}]*grid-template-columns:\s*repeat\(4/);
    expect(fieldsStyle).toMatch(/\.cl-cat-toggle\s*\{[^}]*min-height:\s*var\(--cl-hit-min\)/);
    expect(record).toContain('buildCategoryRankings');
    expect(record).toContain('ledgerRepository.list()');
  });

  it('项目、并排日期和时间、备注共用表单卡并保留四个输入控件', () => {
    const inputCount = (fields.match(/class="cl-field-input(?:\s|")/g) || []).length;
    expect(inputCount).toBe(4);
    expect(fieldsStyle).toMatch(/\.cl-field-pair\s*\{[^}]*display:\s*grid[^}]*grid-template-columns:/)
    expect(fields.match(/class="cl-field-row"/g)?.length).toBe(4);
    expect(fieldsStyle).toMatch(/\.cl-field-card\s*\{[^}]*background:\s*var\(--cl-fill-1\)/);
    expect(fieldsStyle).toMatch(/\.cl-field-card\s*\{[^}]*border-radius:\s*var\(--cl-radius-md\)/);
    expect(fieldsStyle).toMatch(/\.cl-field-row\s*\{[^}]*display:\s*flex/);
    expect(fieldsStyle).toMatch(/\.cl-field-row\s*\{[^}]*min-height:\s*50px/);
    expect(fieldsStyle).toMatch(/\.cl-field-name\s*\{[^}]*min-inline-size:\s*var\(--cl-space-7\)/);
    expect(fieldsStyle).toMatch(/\.cl-field-input\s*\{[^}]*display:\s*block/);
    expect(fieldsStyle).toMatch(/\.cl-field-input\s*\{[^}]*box-sizing:\s*border-box/);
    expect(fieldsStyle).toMatch(/\.cl-field-input\s*\{[^}]*inline-size:\s*100%/);
    expect(fieldsStyle).toMatch(/\.cl-field-input\s*\{[^}]*border:\s*0/);
    expect(fieldsStyle).toContain("cl-field-input[type='date']");
    expect(fieldsStyle).toContain('-webkit-appearance: none');
  });

  it('日期显示值走普通 DOM，原生 date 仅作透明 picker 触发器（1.4.4d iOS 对齐修复）', () => {
    expect(fields).toContain('class="cl-field-value"');
    expect(fields).toContain('cl-field-input--date');
    expect(fieldsStyle).toMatch(/\.cl-field-control\s*\{[^}]*position:\s*relative/);
    expect(fieldsStyle).toMatch(/\.cl-field-control\s*\{[^}]*align-items:\s*center/);
    expect(fieldsStyle).toMatch(/\.cl-field-control\s*\{[^}]*block-size:\s*50px/);
    expect(fieldsStyle).toMatch(/\.cl-field-value\s*\{[^}]*font-size:\s*var\(--cl-fs-headline\)/);
    expect(fieldsStyle).toMatch(/\.cl-field-input--date\s*\{[^}]*position:\s*absolute/);
    expect(fieldsStyle).toMatch(/\.cl-field-input--date\s*\{[^}]*opacity:\s*0/);
  });

  it('时间同样使用可见左对齐文本 + 透明原生 time 输入，清除按钮独立可点', () => {
    expect(fields).toContain('cl-field-time-value');
    expect(fields).toContain('cl-field-input--time');
    expect(fields.replace(/\s+/g, ' ')).toContain("{{ time || '选择时间' }}")
    expect(fieldsStyle).toMatch(/\.cl-field-time-value\s*\{[^}]*position:\s*relative/);
    expect(fieldsStyle).toMatch(/\.cl-field-time-value\s*\{[^}]*display:\s*flex/);
    expect(fieldsStyle).toMatch(/\.cl-field-time-value\s*\{[^}]*min-inline-size:\s*0/);
    expect(fieldsStyle).toMatch(/\.cl-field-input--time\s*\{[^}]*position:\s*absolute/);
    expect(fieldsStyle).toMatch(/\.cl-field-input--time\s*\{[^}]*opacity:\s*0/);
    expect(fieldsStyle).toMatch(/\[type='date'\],[\s\S]*?\[type='time'\]\s*\{[^}]*appearance:\s*none/);
    expect(fieldsStyle).toMatch(/\.cl-field-clear\s*\{[^}]*min-inline-size:\s*var\(--cl-hit-min\)/);
  });

  it('1.4.4c 视觉重构：金额 Hero、分类图标胶囊、键盘浅色键帽、桌面操作区收窄', () => {
    expect(fieldsStyle).toMatch(/\.cl-amount-hero\s*\{[^}]*background:\s*var\(--cl-accent-soft\)/);
    expect(fieldsStyle).toMatch(/\.cl-amount-value\s*\{[^}]*font-size:\s*var\(--cl-fs-money-hero\)/);
    expect(fields).toContain('cl-amount-value--compact');
    expect(fieldsStyle).toMatch(/\.cl-cat-tile--chosen\s*\{[^}]*background:\s*var\(--cl-tab-active-bg\)/);
    expect(fieldsStyle).toMatch(/\.cl-cat-icon\s*\{[^}]*border-radius:\s*var\(--cl-radius-pill\)/);
    expect(numberPadStyle).toMatch(/\.cl-keypad-key\s*\{[^}]*background:\s*var\(--cl-surface\)/);
    expect(numberPadStyle).toMatch(/\.cl-keypad-key\s*\{[^}]*border:\s*1px solid var\(--cl-line\)/);
    expect(sheetStyle).toMatch(/@media \(min-width: 640px\)[\s\S]*\.cl-sheet-foot > \*\s*\{[^}]*max-width:\s*440px/);
  });

  it('表单与键区都在 BottomSheet 内：body 放表单、footer 放键区与保存条', () => {
    const bodyIndex = record.indexOf('<RecordFormFields');
    const footerIndex = record.indexOf('<template #footer>');
    const keypadIndex = record.indexOf('<NumberPad');
    const saveIndex = record.indexOf('.cl-save-button');
    expect(bodyIndex).toBeGreaterThan(record.indexOf('<BottomSheet'));
    expect(footerIndex).toBeGreaterThan(bodyIndex);
    expect(keypadIndex).toBeGreaterThan(footerIndex);
    expect(saveIndex).toBeGreaterThan(keypadIndex);
    expect(record).toContain('role="alert"');
  });

  it('表单错误样式全局共享：删除确认与表单错误都能命中同一危险色/字阶（1.4 收尾 A1）', () => {
    expect(componentsCss).toMatch(/\.cl-form-error\s*\{[^}]*color:\s*var\(--cl-danger\)/);
    expect(componentsCss).toMatch(/\.cl-form-error\s*\{[^}]*font-size:\s*var\(--cl-fs-footnote\)/);
    expect(componentsCss).toMatch(/\.cl-form-error\s*\{[^}]*line-height:\s*var\(--cl-lh-footnote\)/);
    expect(fieldsStyle).not.toContain('.cl-form-error');
    expect(record).toContain('class="cl-form-error"');
    expect(fields).toContain('class="cl-form-error"');
  });
});
