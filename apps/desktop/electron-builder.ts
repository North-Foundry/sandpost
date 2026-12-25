import type { Configuration } from 'electron-builder'
import { diskImage } from './installer/artwork.ts'

/*
 * Name the certificate with electron-builder's variables to sign for distribution.
 */
const macCertificate = Boolean(process.env.CSC_LINK || process.env.CSC_NAME)

export default {
  appId: 'eu.northfoundry.sandpost',
  productName: 'SandPost',
  asar: true,
  directories: {
    output: 'release',
  },
  files: [
    'dist-electron',
    'package.json',
  ],
  extraResources: [
    {
      from: 'native/${platform}-${arch}',
      to: 'native/${platform}-${arch}',
    },
    {
      from: '../frontend/dist',
      to: 'frontend',
    },
  ],
  mac: {
    // Without a certificate, sign locally: Electron's own signature no longer matches the renamed app,
    // and macOS would call a downloaded copy damaged. The hardened runtime needs a real certificate.
    ...(macCertificate ? {} : { identity: '-', hardenedRuntime: false }),
    icon: '../../assets/brand/Sandpost.icon',
    target: [
      'dmg',
      'zip',
    ],
    category: 'public.app-category.developer-tools',
    artifactName: 'sandpost-desktop-${version}-macos-${arch}.${ext}',
  },
  dmg: {
    title: '${productName}',
    // The window opens as large as this image; `disk-image@2x.png` beside it serves Retina displays.
    background: '../../assets/brand/installer/disk-image.png',
    iconSize: diskImage.iconSize,
    iconTextSize: 13,
    contents: [
      { ...diskImage.application, type: 'file' },
      { ...diskImage.applicationsFolder, type: 'link', path: '/Applications' },
    ],
  },
  win: {
    // The About panel reads its icon from a file; Windows draws it at 48 pixels.
    extraResources: [
      {
        from: '../../assets/brand/sandpost-icon-48.png',
        to: 'icon.png',
      },
    ],
    icon: '../../assets/brand/sandpost-icon-1024.png',
    target: [
      'nsis',
    ],
  },
  nsis: {
    // A guided installer: for the current user unless they choose everyone, in a folder they can change.
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    artifactName: 'sandpost-desktop-${version}-windows-${arch}-setup.${ext}',
    include: 'installer/windows.nsh',
    installerSidebar: '../../assets/brand/installer/windows-sidebar.bmp',
    installerHeader: '../../assets/brand/installer/windows-header.bmp',
    // The languages of the interface; Windows' own language selects one, English is the fallback.
    installerLanguages: ['en_US', 'fr_FR', 'it_IT', 'es_ES', 'de_DE', 'da_DK'],
  },
  linux: {
    extraResources: [
      {
        from: '../../assets/brand/sandpost-dock-512.png',
        to: 'icon.png',
      },
    ],
    icon: '../../assets/brand/sandpost-icon-1024.png',
    target: [
      'AppImage',
      'deb',
    ],
    category: 'Development',
  },
} satisfies Configuration
