<script setup lang="ts">
import { useData } from 'vitepress'
import { Button } from '@north-foundry/web-ui/button'
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@north-foundry/web-ui/dialog'
import { computed, onMounted, ref, useId, watch } from 'vue'

const properties = defineProps<{
  /**
   * The Mermaid definition, URI-encoded by the Markdown fence renderer.
   */
  code: string
  /**
   * Caption shown below the diagram and used as its accessible name.
   */
  caption?: string
}>()

const definition = computed(() => decodeURIComponent(properties.code))
const accessibleName = computed(() => properties.caption || 'Diagram')
const renderedSvg = ref('')
const naturalWidth = ref(0)
const failed = ref(false)
const instanceIdentifier = useId().replace(/[^a-zA-Z0-9_-]/g, '')
let renderCount = 0

/**
 * Read the theme's colours for Mermaid, which needs their values and not the names of the tokens.
 */
function readThemeVariables(): Record<string, string> {
  const styles = getComputedStyle(document.documentElement)
  const [card, ink, line, step, ground] = ['--card', '--foreground', '--rule-strong', '--accent', '--muted'].map(
    (token) => styles.getPropertyValue(token).trim(),
  ) as [string, string, string, string, string]
  return {
    background: card,
    fontFamily: getComputedStyle(document.body).fontFamily,
    fontSize: '16px',
    primaryColor: step,
    primaryTextColor: ink,
    primaryBorderColor: line,
    secondaryColor: ground,
    tertiaryColor: ground,
    mainBkg: step,
    nodeBorder: line,
    nodeTextColor: ink,
    textColor: ink,
    titleColor: ink,
    lineColor: ink,
    clusterBkg: ground,
    clusterBorder: line,
    edgeLabelBackground: card,
  }
}

/**
 * Render the definition. Mermaid is imported on demand, so pages without diagrams never load it.
 */
async function renderDiagram(): Promise<void> {
  const currentRender = ++renderCount
  try {
    const { default: mermaid } = await import('mermaid')
    // Text is measured while rendering, so the web font must be ready first.
    await document.fonts.ready
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'base',
      look: 'classic',
      themeVariables: readThemeVariables(),
      // Mermaid names its texts `label`, which is also a small capitals style of web-ui.
      themeCSS: '.label { font-size: 16px; font-weight: 400; line-height: 1.5; letter-spacing: normal; text-transform: none; }',
      flowchart: { curve: 'basis', padding: 12, nodeSpacing: 28, rankSpacing: 36, diagramPadding: 4, minNodeWidth: 0, wrappingWidth: 320 },
    })
    const { svg } = await mermaid.render(`diagram-${instanceIdentifier}-${currentRender}`, definition.value)
    if (currentRender === renderCount) {
      renderedSvg.value = svg
      naturalWidth.value = Number(/viewBox="[-\d.]+ [-\d.]+ ([\d.]+)/.exec(svg)?.[1] ?? 0)
      failed.value = false
    }
  } catch {
    if (currentRender === renderCount) {
      failed.value = true
    }
  }
}

onMounted(renderDiagram)
// The drawing holds the values of the colours, so another scheme needs another drawing.
watch(useData().isDark, renderDiagram, { flush: 'post' })
</script>

<template>
  <figure class="mt-6" data-not-typeset>
    <div class="rounded border bg-card p-4 text-card-foreground">
      <template v-if="renderedSvg">
        <Dialog>
          <div class="flex justify-end">
            <DialogTrigger as-child>
              <Button variant="outline" size="sm" :aria-label="`Enlarge diagram: ${accessibleName}`">Enlarge</Button>
            </DialogTrigger>
          </div>
          <DialogContent size="xl" full-height :aria-describedby="undefined">
            <DialogHeader><DialogTitle>{{ accessibleName }}</DialogTitle></DialogHeader>
            <DialogBody>
              <div class="diagram enlarged" role="img" :aria-label="accessibleName" v-html="renderedSvg" />
            </DialogBody>
          </DialogContent>
        </Dialog>
        <div
          class="diagram mt-2 overflow-x-auto"
          role="img"
          tabindex="0"
          :aria-label="accessibleName"
          :style="naturalWidth ? { '--diagram-natural-width': `${naturalWidth}px` } : undefined"
          v-html="renderedSvg"
        />
      </template>
      <!-- Until it is drawn, the definition holds the place of the diagram. -->
      <pre v-else class="min-h-48 overflow-x-auto text-control" :class="{ invisible: !failed }"><code>{{ definition }}</code></pre>
    </div>
    <figcaption v-if="caption" class="mt-2 text-control text-muted-foreground">{{ caption }}</figcaption>
  </figure>
</template>

<style scoped>
/* The drawing is Mermaid's, so only its size and the marked nodes are set here. */
.diagram {
  display: flex;
  justify-content: safe center;
}

.diagram :deep(svg) {
  max-width: 100%;
  height: auto;
}

.diagram :deep(.node.accent :is(rect, path, polygon)) {
  fill: var(--current-mark) !important;
}

/* Dark words on the gold of the marked nodes, in both schemes. */
.diagram :deep(.node.accent :is(.label, .label *)) {
  color: light-dark(var(--foreground), var(--background)) !important;
  fill: light-dark(var(--foreground), var(--background)) !important;
}

.enlarged :deep(svg) {
  width: 100%;
  max-width: 1100px !important;
}

/* Phones keep the drawing at its natural size and scroll it, rather than shrinking the text. */
@media (max-width: 40rem) {
  .diagram:not(.enlarged) :deep(svg) {
    flex-shrink: 0;
    width: var(--diagram-natural-width, 100%);
    max-width: none !important;
  }
}
</style>
