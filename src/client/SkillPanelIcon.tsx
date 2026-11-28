/** 左侧栏 SkillClaw 入口图标；sidebar 持有按钮、标签与选中态。
 *  图标内联 SVG（爪形），不引 @deepseek-ai/* 模块——hostRequire 静态表
 *  只保 react 系，外部包要走 dsh.client.external 声明，省一个失败面。
 */
export function SkillPanelIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox='0 0 16 16' fill='none' xmlns='http://www.w3.org/2000/svg' aria-hidden='true'>
      <circle cx='4.5' cy='5' r='1.8' fill='currentColor' opacity='.9'/>
      <circle cx='8' cy='3.6' r='1.8' fill='currentColor'/>
      <circle cx='11.5' cy='5' r='1.8' fill='currentColor' opacity='.9'/>
      <path d='M8 6.6c2.6 0 4.4 2 4.4 4.3 0 1.5-1 2.7-2.5 2.7-.9 0-1.3-.4-1.9-.4s-1 .4-1.9.4c-1.5 0-2.5-1.2-2.5-2.7C3.6 8.6 5.4 6.6 8 6.6Z' fill='currentColor'/>
    </svg>
  )
}
