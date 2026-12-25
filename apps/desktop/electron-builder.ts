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
    icon: '../../assets/brand/sandpost-icon-1024.png',
    target: [
      'nsis',
    ],
  },
  linux: {
    icon: '../../assets/brand/sandpost-icon-1024.png',
    target: [
      'AppImage',
      'deb',
    ],
    category: 'Development',
  },
} satisfies Configuration
