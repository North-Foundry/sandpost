import type { Configuration } from 'electron-builder'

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
    icon: '../../assets/brand/Sandpost.icon',
    target: [
      'dmg',
      'zip',
    ],
    category: 'public.app-category.developer-tools',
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
