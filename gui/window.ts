import { createBadgeSlots } from "./badge-slots"
import { PLUGIN_TITLE, SETTINGS_PAGE_ID } from "./constants"
import { registerContributions } from "./contributions"
import type { PeakBadgeSettings } from "./lib/settings"
import { createPoller, type Poller } from "./poller"
import { createSettingsPageController, type SettingsPageController } from "./settings-page"
import { createGuiSettingsSync, type GuiSettingsSync } from "./settings-sync"

type RuntimeServices = {
  readonly Server: ServerService
  readonly Sessions: SessionsService
  readonly Composer: ComposerService
  readonly Servers: ServersService
  readonly Models: ModelsService
  readonly Theme: ThemeService
  readonly System: SystemService
  readonly Layout: LayoutService
  readonly Toast: ToastService
  readonly Dialog: DialogService
}

function getRuntimeServices(ctx: WindowContext): RuntimeServices {
  return {
    Server: ctx.GetService("Server"),
    Sessions: ctx.GetService("Sessions"),
    Composer: ctx.GetService("Composer"),
    Servers: ctx.GetService("Servers"),
    Models: ctx.GetService("Models"),
    Theme: ctx.GetService("Theme"),
    System: ctx.GetService("System"),
    Layout: ctx.GetService("Layout"),
    Toast: ctx.GetService("Toast"),
    Dialog: ctx.GetService("Dialog"),
  }
}

function createWindowSync(
  services: RuntimeServices,
  changed: { Fire(): void },
  getPage: () => SettingsPageController | undefined,
  getPoller: () => Poller | undefined,
): GuiSettingsSync {
  return createGuiSettingsSync({
    Server: services.Server,
    Sessions: services.Sessions,
    Servers: services.Servers,
    onChange: () => changed.Fire(),
    onSettings: (next) => {
      getPage()?.syncEditors(next)
      getPoller()?.refresh()
      getPoller()?.schedule()
    },
    onSaveError: () => {
      services.Toast.Show({
        title: `${PLUGIN_TITLE} settings`,
        description: "Could not save the shared settings. Showing the server's values.",
        variant: "error",
      })
    },
  })
}

function pageDeps(
  sync: GuiSettingsSync,
  services: RuntimeServices,
  changed: { Version(): number },
) {
  return {
    changed,
    getSettings: () => sync.getSettings(),
    getError: () => sync.getError(),
    getVersion: () => sync.getVersion(),
    getDebugInfo: () => sync.getDebugInfo(),
    save: (next: PeakBadgeSettings) => sync.save(next),
    reset: () => sync.reset(),
    refresh: async (force?: boolean) => {
      await sync.refresh(force)
      await sync.refreshDebug()
    },
    clearDebug: () => sync.clearDebug(),
    Toast: services.Toast,
    Dialog: services.Dialog,
    System: services.System,
    Theme: services.Theme,
  }
}

function connectRefreshSignals(services: RuntimeServices, changed: { Fire(): void }): void {
  services.Sessions.Changed.Connect(() => changed.Fire())
  services.Sessions.RoutedChanged.Connect(() => changed.Fire())
  services.Models.Changed.Connect(() => changed.Fire())
  services.Theme.Changed.Connect(() => changed.Fire())
}

function connectDispose(
  ctx: WindowContext,
  sync: GuiSettingsSync,
  page: SettingsPageController,
  poller: Poller,
): void {
  ctx.Disposing.Connect(() => {
    poller.dispose()
    sync.stop()
    page.dispose()
  })
}

export function createWindow(ctx: WindowContext): void {
  const services = getRuntimeServices(ctx)
  const changed = ctx.CreateSignal()
  let page: SettingsPageController | undefined
  let poller: Poller | undefined
  const sync = createWindowSync(services, changed, () => page, () => poller)
  page = createSettingsPageController(ctx, pageDeps(sync, services, changed))
  poller = createPoller({
    getSettings: () => sync.getSettings(),
    now: () => services.System.Now(),
    fire: () => changed.Fire(),
  })
  const slots = createBadgeSlots({
    Sessions: services.Sessions,
    Composer: services.Composer,
    Theme: services.Theme,
    System: services.System,
    getSettings: () => sync.getSettings(),
    getTick: () => poller.tick(),
  })
  registerContributions(ctx, {
    page,
    slots,
    openSettings: () => services.Layout.OpenSettings(SETTINGS_PAGE_ID),
  })
  connectRefreshSignals(services, changed)
  connectDispose(ctx, sync, page, poller)
  poller.refresh()
  poller.schedule()
  sync.start()
}
