import {
  PLUGIN_TITLE,
  SETTINGS_COMMAND_DESCRIPTION,
  SETTINGS_COMMAND_ID,
  SETTINGS_COMMAND_TITLE,
  SETTINGS_ENTRIES,
  SETTINGS_PAGE_DESCRIPTION,
  SETTINGS_PAGE_ICON,
  SETTINGS_PAGE_ID,
} from "./constants"
import type { BadgeSlots } from "./badge-slots"
import type { SettingsPageController } from "./settings-page"

export type ContributionDeps = {
  readonly page: SettingsPageController
  readonly slots: BadgeSlots
  readonly openSettings: () => void
}

function addSettingsPage(ctx: WindowContext, page: SettingsPageController): void {
  ctx.AddSettingsPage({
    id: SETTINGS_PAGE_ID,
    title: PLUGIN_TITLE,
    description: SETTINGS_PAGE_DESCRIPTION,
    icon: SETTINGS_PAGE_ICON,
    entries: SETTINGS_ENTRIES,
    render: (view) => page.render(view),
  })
}

function addSettingsCommand(ctx: WindowContext, openSettings: () => void): void {
  ctx.AddCommand({
    id: SETTINGS_COMMAND_ID,
    title: SETTINGS_COMMAND_TITLE,
    description: SETTINGS_COMMAND_DESCRIPTION,
    group: PLUGIN_TITLE,
    run: openSettings,
  })
}

function addBadgeSlots(ctx: WindowContext, slots: BadgeSlots): void {
  ctx.AddSlot({
    id: "session-header",
    at: "session.header",
    order: 100,
    render: (view, props) => slots.renderHeader(view, props),
  })
  ctx.AddSlot({
    id: "home-bottom",
    at: "window.bottom",
    order: 10,
    render: (view, props) => slots.renderHome(view, props),
  })
}

export function registerContributions(ctx: WindowContext, deps: ContributionDeps): void {
  addSettingsPage(ctx, deps.page)
  addSettingsCommand(ctx, deps.openSettings)
  addBadgeSlots(ctx, deps.slots)
}
