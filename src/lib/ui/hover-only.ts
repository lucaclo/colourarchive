// Hover never sticks on touch (round 18, Q5). A tap on a phone or iPad sets
// :hover and leaves it set until the next tap somewhere else, so a hover style
// stays lit on whatever was last touched. This PostCSS step, run on every
// stylesheet by Vite (astro.config.mjs), puts each selector that needs :hover
// inside `@media (hover: hover)`, where there is a pointer that hovers.
// Selectors that only say :not(:hover) are left alone: with no hover they
// should always apply. Rules already inside a hover or pointer query are left
// as written.
import type { AtRule, Plugin, Rule } from 'postcss';

const NOT_GROUP = /:not\((?:[^()]|\([^()]*\))*\)/g;

const IS_GROUP = /:(is|where)\(([^()]*)\)/g;

/** The selector with `:hover` taken out of any :is() or :where() list that
 *  has other ways in, e.g. `.cell:is(:hover, .selected)` → `.cell:is(.selected)`. */
export function withoutHover(selector: string): string {
  return selector.replace(IS_GROUP, (all, fn: string, list: string) => {
    const rest = list.split(',').map((x) => x.trim()).filter((x) => x !== ':hover');
    return rest.length ? `:${fn}(${rest.join(', ')})` : all;
  });
}

/** True when the selector says :hover anywhere outside :not(). */
export function needsHover(selector: string): boolean {
  return selector.replace(NOT_GROUP, '').includes(':hover');
}

const decided = (rule: Rule) => {
  for (let p = rule.parent; p && p.type !== 'root'; p = p.parent) {
    if (p.type !== 'atrule') continue;
    const at = p as AtRule;
    if (/keyframes$/i.test(at.name)) return true;
    if (at.name === 'media' && /\b(any-)?(hover|pointer)\b/.test(at.params)) return true;
  }
  return false;
};

export function hoverOnly(): Plugin {
  return {
    postcssPlugin: 'hover-only-where-hover',
    Once(root, { atRule }) {
      const rules: Rule[] = [];
      root.walkRules((r) => { if (r.selector.includes(':hover') && !decided(r)) rules.push(r); });
      for (const rule of rules) {
        const hovered = rule.selectors.filter(needsHover);
        if (!hovered.length) continue;
        // What still applies with no hover: the other selectors, and hover
        // selectors that have another way in once :hover is taken out.
        const kept = rule.selectors.flatMap((s) => {
          if (!needsHover(s)) return [s];
          const w = withoutHover(s);
          return needsHover(w) ? [] : [w];
        });
        const wrap = atRule({ name: 'media', params: '(hover: hover)' });
        if (!kept.length) {
          rule.replaceWith(wrap);
          wrap.append(rule);
        } else {
          const copy = rule.clone({ selectors: hovered });
          rule.selectors = kept;
          rule.after(wrap);
          wrap.append(copy);
        }
      }
    },
  };
}
hoverOnly.postcss = true;
