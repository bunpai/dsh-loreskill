/** 左侧栏 LoreSkill 入口图标；sidebar 持有按钮、标签与选中态。
 *  图标内联 SVG（沉积地层+结晶菱形——漏斗状层理是「沉淀/蒸馏」意象，
 *  顶部菱形是结晶出的技能），不引 @deepseek-ai/* 模块——hostRequire 静态表
 *  只保 react 系，外部包要走 dsh.client.external 声明，省一个失败面。
 */
export function SkillPanelIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox='0 0 16 16' fill='none' xmlns='http://www.w3.org/2000/svg' aria-hidden='true'>
      <path d='M8 1.4 10.3 3.7 8 6 5.7 3.7Z' fill='currentColor'/>
      <rect x='1.8' y='7.4' width='12.4' height='1.7' rx='.85' fill='currentColor' opacity='.95'/>
      <rect x='3.2' y='10.2' width='9.6' height='1.7' rx='.85' fill='currentColor' opacity='.72'/>
      <rect x='4.8' y='13' width='6.4' height='1.7' rx='.85' fill='currentColor' opacity='.5'/>
    </svg>
  )
}
