import type { MessageBoxOptions, MessageBoxReturnValue } from 'electron'
import type { MenuLocale } from './menu-labels'

/**
 * The texts of the notice.
 */
interface NoticeLabels {
  message: string
  detail: string
  openAtLogin: string
  quit: string
  cancel: string
}

/**
 * The names of the setting and of the menu item repeat the interface's catalogs and `menu-labels.ts`.
 */
export const noticeLabels: Record<MenuLocale, NoticeLabels> = {
  en: {
    message: 'Sandpost keeps running in the background',
    detail: 'SMTP, IMAP and HTTP stay on after you quit, so your mail client keeps working. You can change this in Settings, or choose Quit and Stop Server.',
    openAtLogin: 'Start Sandpost in the background at login', quit: 'Quit', cancel: 'Cancel',
  },
  fr: {
    message: 'Sandpost continue en arrière-plan',
    detail: 'SMTP, IMAP et HTTP restent actifs après la fermeture : votre client de messagerie continue de fonctionner. Vous pouvez changer cela dans les réglages, ou choisir Quitter et arrêter le serveur.',
    openAtLogin: 'Démarrer Sandpost en arrière-plan à l’ouverture de session', quit: 'Quitter', cancel: 'Annuler',
  },
  it: {
    message: 'Sandpost continua in background',
    detail: 'SMTP, IMAP e HTTP restano attivi dopo l’uscita, così il tuo client di posta continua a funzionare. Puoi cambiarlo nelle Impostazioni, o scegliere Esci e ferma il server.',
    openAtLogin: 'Avvia Sandpost in background all’accesso', quit: 'Esci', cancel: 'Annulla',
  },
  es: {
    message: 'Sandpost sigue en segundo plano',
    detail: 'SMTP, IMAP y HTTP siguen activos al salir, así que tu cliente de correo sigue funcionando. Puedes cambiarlo en Ajustes, o elegir Salir y detener el servidor.',
    openAtLogin: 'Iniciar Sandpost en segundo plano al iniciar sesión', quit: 'Salir', cancel: 'Cancelar',
  },
  de: {
    message: 'Sandpost läuft im Hintergrund weiter',
    detail: 'SMTP, IMAP und HTTP bleiben nach dem Beenden aktiv, dein Mailprogramm funktioniert also weiter. Du kannst das in den Einstellungen ändern oder „Beenden und Server stoppen“ wählen.',
    openAtLogin: 'Sandpost bei der Anmeldung im Hintergrund starten', quit: 'Beenden', cancel: 'Abbrechen',
  },
  da: {
    message: 'Sandpost fortsætter i baggrunden',
    detail: 'SMTP, IMAP og HTTP forbliver aktive, når du afslutter, så dit mailprogram fortsat virker. Du kan ændre det i Indstillinger eller vælge Afslut og stop serveren.',
    openAtLogin: 'Start Sandpost i baggrunden ved login', quit: 'Afslut', cancel: 'Annuller',
  },
}

/**
 * What the notice needs from the main process.
 */
export interface QuitNoticeHost {
  /**
   * Whether the user still has to be told; never when quitting stops everything.
   */
  needed(): boolean
  locale(): MenuLocale
  opensAtLogin(): boolean
  show(options: MessageBoxOptions): Promise<MessageBoxReturnValue>

  /**
   * Save that the user has read the notice, with their choice about opening at login.
   */
  answered(openAtLogin: boolean): void
  quit(): void
}

/**
 * Quits the app, the first time telling that the server goes on and asking whether to start it at login.
 */
export class QuitNotice {
  private showing = false

  constructor(private readonly host: QuitNoticeHost) {}

  /**
   * Quit as the user asked. Cancelling keeps the notice for the next time.
   */
  async quit(): Promise<void> {
    if (this.showing) return
    if (!this.host.needed()) return this.host.quit()
    const labels = noticeLabels[this.host.locale()]
    this.showing = true
    try {
      const { response, checkboxChecked } = await this.host.show({
        type: 'info',
        message: labels.message,
        detail: labels.detail,
        checkboxLabel: labels.openAtLogin,
        checkboxChecked: this.host.opensAtLogin(),
        buttons: [labels.quit, labels.cancel],
        defaultId: 0,
        cancelId: 1,
      })
      if (response !== 0) return
      this.host.answered(checkboxChecked)
    } finally { this.showing = false }
    this.host.quit()
  }
}
