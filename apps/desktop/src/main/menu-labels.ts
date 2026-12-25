/**
 * Every text of the native menu and the About panel.
 */
export interface MenuLabels {
  description: string
  license: string
  about: string
  settings: string
  services: string
  hide: string
  hideOthers: string
  showAll: string
  quit: string
  file: string
  newItem: string
  smartFolder: string
  addressInbox: string
  folder: string
  persona: string
  closeWindow: string
  edit: string
  undo: string
  redo: string
  cut: string
  copy: string
  paste: string
  pasteAndMatchStyle: string
  selectAll: string
  search: string
  view: string
  actualSize: string
  zoomIn: string
  zoomOut: string
  fullScreen: string
  reload: string
  developerTools: string
  go: string
  inbox: string
  trash: string
  users: string
  scopes: string
  message: string
  markSeen: string
  markUnseen: string
  flag: string
  unflag: string
  checkLinks: string
  download: string
  moveToInbox: string
  moveToTrash: string
  deletePermanently: string
  window: string
  minimize: string
  zoomWindow: string
  bringAllToFront: string
  help: string
  repository: string
  releases: string
  reportProblem: string
  copyDiagnostics: string
}

/**
 * The menu lives in the main process, which cannot read the interface's catalogs, so it has its own.
 * Names of pages and folders repeat the wording of `apps/frontend/src/i18n`.
 */
export const menuLabels = {
  en: {
    description: 'Catch and inspect email while you develop.', license: 'MIT License',
    about: 'About Sandpost', settings: 'Settings…', services: 'Services', hide: 'Hide Sandpost',
    hideOthers: 'Hide Others', showAll: 'Show All', quit: 'Quit Sandpost',
    file: 'File', newItem: 'New', smartFolder: 'Smart Folder…', addressInbox: 'Address Inbox…',
    folder: 'Folder…', persona: 'Persona…', closeWindow: 'Close Window',
    edit: 'Edit', undo: 'Undo', redo: 'Redo', cut: 'Cut', copy: 'Copy', paste: 'Paste',
    pasteAndMatchStyle: 'Paste and Match Style', selectAll: 'Select All', search: 'Search',
    view: 'View', actualSize: 'Actual Size', zoomIn: 'Zoom In', zoomOut: 'Zoom Out',
    fullScreen: 'Toggle Full Screen', reload: 'Reload', developerTools: 'Developer Tools',
    go: 'Go', inbox: 'Inbox', trash: 'Trash', users: 'Users', scopes: 'Scopes',
    message: 'Message', markSeen: 'Mark as Read', markUnseen: 'Mark as Unread', flag: 'Flag',
    unflag: 'Remove Flag', checkLinks: 'Check Links', download: 'Download .eml',
    moveToInbox: 'Move to Inbox', moveToTrash: 'Move to Trash', deletePermanently: 'Delete Permanently…',
    window: 'Window', minimize: 'Minimize', zoomWindow: 'Zoom', bringAllToFront: 'Bring All to Front',
    help: 'Help', repository: 'Sandpost on GitHub', releases: 'Release Notes',
    reportProblem: 'Report a Problem', copyDiagnostics: 'Copy Diagnostic Information',
  },
  fr: {
    description: 'Capturez et inspectez les e-mails pendant le développement.', license: 'Licence MIT',
    about: 'À propos de Sandpost', settings: 'Réglages…', services: 'Services', hide: 'Masquer Sandpost',
    hideOthers: 'Masquer les autres', showAll: 'Tout afficher', quit: 'Quitter Sandpost',
    file: 'Fichier', newItem: 'Nouveau', smartFolder: 'Dossier intelligent…', addressInbox: 'Boîte par adresse…',
    folder: 'Dossier…', persona: 'Persona…', closeWindow: 'Fermer la fenêtre',
    edit: 'Édition', undo: 'Annuler', redo: 'Rétablir', cut: 'Couper', copy: 'Copier', paste: 'Coller',
    pasteAndMatchStyle: 'Coller sans mise en forme', selectAll: 'Tout sélectionner', search: 'Rechercher',
    view: 'Présentation', actualSize: 'Taille réelle', zoomIn: 'Zoom avant', zoomOut: 'Zoom arrière',
    fullScreen: 'Activer/désactiver le plein écran', reload: 'Recharger', developerTools: 'Outils de développement',
    go: 'Aller', inbox: 'Boîte de réception', trash: 'Corbeille', users: 'Utilisateurs', scopes: 'Périmètres',
    message: 'Message', markSeen: 'Marquer comme lu', markUnseen: 'Marquer comme non lu', flag: 'Signaler',
    unflag: 'Retirer le signalement', checkLinks: 'Vérifier les liens', download: 'Télécharger le .eml',
    moveToInbox: 'Déplacer vers la boîte de réception', moveToTrash: 'Placer dans la corbeille', deletePermanently: 'Supprimer définitivement…',
    window: 'Fenêtre', minimize: 'Réduire', zoomWindow: 'Zoom', bringAllToFront: 'Tout ramener au premier plan',
    help: 'Aide', repository: 'Sandpost sur GitHub', releases: 'Notes de version',
    reportProblem: 'Signaler un problème', copyDiagnostics: 'Copier les informations de diagnostic',
  },
  it: {
    description: 'Cattura e ispeziona le email durante lo sviluppo.', license: 'Licenza MIT',
    about: 'Informazioni su Sandpost', settings: 'Impostazioni…', services: 'Servizi', hide: 'Nascondi Sandpost',
    hideOthers: 'Nascondi altre', showAll: 'Mostra tutte', quit: 'Esci da Sandpost',
    file: 'File', newItem: 'Nuovo', smartFolder: 'Cartella smart…', addressInbox: 'Casella per indirizzo…',
    folder: 'Cartella…', persona: 'Persona…', closeWindow: 'Chiudi finestra',
    edit: 'Modifica', undo: 'Annulla', redo: 'Ripristina', cut: 'Taglia', copy: 'Copia', paste: 'Incolla',
    pasteAndMatchStyle: 'Incolla senza formattazione', selectAll: 'Seleziona tutto', search: 'Cerca',
    view: 'Vista', actualSize: 'Dimensioni reali', zoomIn: 'Ingrandisci', zoomOut: 'Riduci',
    fullScreen: 'Attiva/disattiva schermo intero', reload: 'Ricarica', developerTools: 'Strumenti di sviluppo',
    go: 'Vai', inbox: 'Posta in arrivo', trash: 'Cestino', users: 'Utenti', scopes: 'Ambiti',
    message: 'Messaggio', markSeen: 'Segna come letto', markUnseen: 'Segna come da leggere', flag: 'Contrassegna',
    unflag: 'Rimuovi contrassegno', checkLinks: 'Controlla link', download: 'Scarica .eml',
    moveToInbox: 'Sposta nella posta in arrivo', moveToTrash: 'Sposta nel cestino', deletePermanently: 'Elimina definitivamente…',
    window: 'Finestra', minimize: 'Contrai', zoomWindow: 'Zoom', bringAllToFront: 'Porta tutto in primo piano',
    help: 'Aiuto', repository: 'Sandpost su GitHub', releases: 'Novità delle versioni',
    reportProblem: 'Segnala un problema', copyDiagnostics: 'Copia informazioni diagnostiche',
  },
  es: {
    description: 'Captura e inspecciona correos durante el desarrollo.', license: 'Licencia MIT',
    about: 'Acerca de Sandpost', settings: 'Ajustes…', services: 'Servicios', hide: 'Ocultar Sandpost',
    hideOthers: 'Ocultar otros', showAll: 'Mostrar todo', quit: 'Salir de Sandpost',
    file: 'Archivo', newItem: 'Nuevo', smartFolder: 'Carpeta inteligente…', addressInbox: 'Bandeja por dirección…',
    folder: 'Carpeta…', persona: 'Persona…', closeWindow: 'Cerrar ventana',
    edit: 'Edición', undo: 'Deshacer', redo: 'Rehacer', cut: 'Cortar', copy: 'Copiar', paste: 'Pegar',
    pasteAndMatchStyle: 'Pegar sin formato', selectAll: 'Seleccionar todo', search: 'Buscar',
    view: 'Visualización', actualSize: 'Tamaño real', zoomIn: 'Ampliar', zoomOut: 'Reducir',
    fullScreen: 'Activar/desactivar pantalla completa', reload: 'Recargar', developerTools: 'Herramientas de desarrollo',
    go: 'Ir', inbox: 'Bandeja de entrada', trash: 'Papelera', users: 'Usuarios', scopes: 'Ámbitos',
    message: 'Mensaje', markSeen: 'Marcar como leído', markUnseen: 'Marcar como no leído', flag: 'Marcar con indicador',
    unflag: 'Quitar indicador', checkLinks: 'Comprobar enlaces', download: 'Descargar .eml',
    moveToInbox: 'Mover a la bandeja de entrada', moveToTrash: 'Mover a la papelera', deletePermanently: 'Eliminar definitivamente…',
    window: 'Ventana', minimize: 'Minimizar', zoomWindow: 'Zoom', bringAllToFront: 'Traer todo al frente',
    help: 'Ayuda', repository: 'Sandpost en GitHub', releases: 'Notas de las versiones',
    reportProblem: 'Informar de un problema', copyDiagnostics: 'Copiar información de diagnóstico',
  },
  de: {
    description: 'E-Mails während der Entwicklung abfangen und prüfen.', license: 'MIT-Lizenz',
    about: 'Über Sandpost', settings: 'Einstellungen…', services: 'Dienste', hide: 'Sandpost ausblenden',
    hideOthers: 'Andere ausblenden', showAll: 'Alle einblenden', quit: 'Sandpost beenden',
    file: 'Datei', newItem: 'Neu', smartFolder: 'Intelligenter Ordner…', addressInbox: 'Adresspostfach…',
    folder: 'Ordner…', persona: 'Persona…', closeWindow: 'Fenster schließen',
    edit: 'Bearbeiten', undo: 'Widerrufen', redo: 'Wiederholen', cut: 'Ausschneiden', copy: 'Kopieren', paste: 'Einsetzen',
    pasteAndMatchStyle: 'Ohne Formatierung einsetzen', selectAll: 'Alles auswählen', search: 'Suchen',
    view: 'Darstellung', actualSize: 'Originalgröße', zoomIn: 'Vergrößern', zoomOut: 'Verkleinern',
    fullScreen: 'Vollbildmodus ein/aus', reload: 'Neu laden', developerTools: 'Entwicklerwerkzeuge',
    go: 'Gehe zu', inbox: 'Posteingang', trash: 'Papierkorb', users: 'Benutzer', scopes: 'Bereiche',
    message: 'Nachricht', markSeen: 'Als gelesen markieren', markUnseen: 'Als ungelesen markieren', flag: 'Markieren',
    unflag: 'Markierung entfernen', checkLinks: 'Links prüfen', download: '.eml herunterladen',
    moveToInbox: 'In den Posteingang verschieben', moveToTrash: 'In den Papierkorb verschieben', deletePermanently: 'Endgültig löschen…',
    window: 'Fenster', minimize: 'Im Dock ablegen', zoomWindow: 'Zoomen', bringAllToFront: 'Alle nach vorne bringen',
    help: 'Hilfe', repository: 'Sandpost auf GitHub', releases: 'Versionshinweise',
    reportProblem: 'Problem melden', copyDiagnostics: 'Diagnoseinformationen kopieren',
  },
  da: {
    description: 'Opfang og undersøg e-mails under udvikling.', license: 'MIT-licens',
    about: 'Om Sandpost', settings: 'Indstillinger…', services: 'Tjenester', hide: 'Skjul Sandpost',
    hideOthers: 'Skjul andre', showAll: 'Vis alle', quit: 'Afslut Sandpost',
    file: 'Arkiv', newItem: 'Ny', smartFolder: 'Smart mappe…', addressInbox: 'Adresseindbakke…',
    folder: 'Mappe…', persona: 'Persona…', closeWindow: 'Luk vindue',
    edit: 'Rediger', undo: 'Fortryd', redo: 'Gentag', cut: 'Klip', copy: 'Kopier', paste: 'Indsæt',
    pasteAndMatchStyle: 'Indsæt uden formatering', selectAll: 'Vælg alt', search: 'Søg',
    view: 'Oversigt', actualSize: 'Faktisk størrelse', zoomIn: 'Zoom ind', zoomOut: 'Zoom ud',
    fullScreen: 'Fuld skærm til/fra', reload: 'Genindlæs', developerTools: 'Udviklerværktøjer',
    go: 'Gå', inbox: 'Indbakke', trash: 'Papirkurv', users: 'Brugere', scopes: 'Områder',
    message: 'Besked', markSeen: 'Markér som læst', markUnseen: 'Markér som ulæst', flag: 'Markér med flag',
    unflag: 'Fjern flag', checkLinks: 'Kontrollér links', download: 'Download .eml',
    moveToInbox: 'Flyt til indbakken', moveToTrash: 'Flyt til papirkurven', deletePermanently: 'Slet permanent…',
    window: 'Vindue', minimize: 'Minimer', zoomWindow: 'Zoom', bringAllToFront: 'Anbring alle forrest',
    help: 'Hjælp', repository: 'Sandpost på GitHub', releases: 'Versionsnoter',
    reportProblem: 'Rapportér et problem', copyDiagnostics: 'Kopiér diagnostiske oplysninger',
  },
} satisfies Record<string, MenuLabels>

export type MenuLocale = keyof typeof menuLabels

/**
 * Match a language tag such as `it-IT` to a menu language, or English.
 */
export function resolveMenuLocale(language: string): MenuLocale {
  const base = language.toLowerCase().split(/[-_]/)[0]
  return Object.hasOwn(menuLabels, base) ? base as MenuLocale : 'en'
}
