// Bridge between the vendored Thinking Orbs ES module and Grauque's classic scripts.
// Docs: https://thinkingorbs.com — MIT © Yogesh.
import { mountOrb, VARIANTS } from './thinking-orbs.js';

window.ThinkingOrbs = { mountOrb, VARIANTS };

// Mount orbs declared statically as <svg data-orb="idle" data-orb-size="16"></svg>.
// Runs after DOM parse (module scripts are deferred), so all static markup exists.
function mountStaticOrbs(root) {
  (root || document).querySelectorAll('svg[data-orb]').forEach((svg) => {
    if (svg.dataset.orbMounted) return;
    svg.dataset.orbMounted = '1';
    const size = parseFloat(svg.getAttribute('data-orb-size')) || 20;
    // Tiny orbs need fewer, fatter dots to stay crisp.
    const density = size <= 14 ? 0.45 : size <= 22 ? 0.7 : 1;
    // Decorative orbs stay decorative. Without this guard the bridge turned
    // every aria-hidden orb into role="img" aria-label="Status", polluting the
    // accessible names of buttons such as the model selector.
    const decorative = svg.getAttribute('aria-hidden') === 'true';
    mountOrb(svg, {
      state: svg.getAttribute('data-orb') || 'idle',
      variant: svg.getAttribute('data-orb-variant') || undefined,
      size,
      density,
      label: decorative ? undefined : (svg.getAttribute('aria-label') || 'Status')
    });
  });
}

mountStaticOrbs(document);
window.ThinkingOrbs.mountStaticOrbs = mountStaticOrbs;
