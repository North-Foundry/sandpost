import { defineConfig } from 'eslint/config'
import { node, vue } from '@north-foundry/eslint-config'

export default defineConfig(
  { ignores: ['dist/**', '.library/**', 'vendor/**'] },
  { files: ['src/**/*.{ts,vue}'], extends: [vue] },
  { files: ['*.ts', 'scripts/**/*.ts'], extends: [node] }
)
