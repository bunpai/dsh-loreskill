/**
 * client —— SkillClaw 面板（右入口：左侧栏图标 → 全局 main 面板页）。
 *
 * 照 ui-plugin-manager 活例：'main' keyed 槽位挂页面、
 * 'sidebar.panellist' 挂入口图标（同 id 把两者绑成一对）。
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { SkillClawPage } from './SkillClawPage.tsx'
import { SkillPanelIcon } from './SkillPanelIcon.tsx'
import { SkillClawSettings } from './SkillClawSettings.tsx'

export const name = 'dsh-skillclaw/client'
export const inject = ['slots']

export function apply(ctx: ClientContext): void {
  ctx.slots.inject('main', () => ctx.slots.register(
    { name: 'main', key: 'skillclaw' },
    SkillClawPage,
  ))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(
    { name: 'sidebar.panellist', id: 'skillclaw', order: 8, label: () => 'SkillClaw' },
    SkillPanelIcon,
  ))
  ctx.slots.inject('settings.section', () => ctx.slots.register(
    { name: 'settings.section', id: 'dsh-skillclaw', order: 60, label: () => 'SkillClaw' },
    SkillClawSettings,
  ))
}
