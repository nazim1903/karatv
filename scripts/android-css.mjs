// Makes the built styles work on older TV web engines (Fire Stick WebViews can be Chrome 90 or
// older): flattens @layer (Chrome 99+), turns oklch and color-mix colours into plain rgba, turns
// the separate `translate:` / `scale:` properties (Chrome 104+) into `transform`, then lets
// lightningcss lower the rest. Runs on dist-android only; the web build is untouched.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import postcss from "postcss";
import { transform, browserslistToTargets } from "lightningcss";

const dir = process.argv[2] ?? "dist-android/client/assets";
const TARGET = ["chrome 69"];

// --- colours ---------------------------------------------------------------------------------
function oklchToRgb(L, C, H) {
  const h = (H * Math.PI) / 180, a = C * Math.cos(h), b = C * Math.sin(h);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b, m_ = L - 0.1055613458 * a - 0.0638541728 * b, s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
  const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return lin.map((x) => Math.round(255 * Math.min(1, Math.max(0, x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055))));
}
const num = (v, pct = 1) => (v.endsWith("%") ? (parseFloat(v) / 100) * pct : parseFloat(v));
/** "oklch(…)" / "#abc" / "rgb(…)" / "transparent" / named → [r,g,b,a] or null */
function parseColor(c) {
  c = c.trim();
  let m = /^oklch\(\s*([\d.]+%?)\s+([\d.]+%?)\s+([\d.]+)(?:deg)?\s*(?:\/\s*([\d.]+%?))?\s*\)$/i.exec(c);
  if (m) return [...oklchToRgb(num(m[1]), num(m[2], 0.4), parseFloat(m[3])), m[4] ? num(m[4]) : 1];
  m = /^#([0-9a-f]{3,8})$/i.exec(c);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map((x) => x + x).join("");
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
  }
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i.exec(c);
  if (m) return [+m[1], +m[2], +m[3], m[4] ? num(m[4]) : 1];
  if (c === "transparent") return [0, 0, 0, 0];
  if (c === "white" || c === "#fff") return [255, 255, 255, 1];
  if (c === "black") return [0, 0, 0, 1];
  if (c === "currentcolor" || c === "currentColor") return null;
  return null;
}
const rgba = ([r, g, b, a]) => (a >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${+a.toFixed(3)})`);

let vars = {};
function resolve(v, depth = 0) {
  if (depth > 10) return v;
  return v.replace(/var\((--[\w-]+)(?:,\s*([^()]*))?\)/g, (all, name, fb) => (vars[name] !== undefined ? resolve(vars[name], depth + 1) : fb ?? all));
}
function fixColors(value) {
  let v = value;
  // color-mix(in oklab|srgb, X P%, transparent) → X with P% opacity
  v = v.replace(/color-mix\(in [a-z]+,\s*((?:[^(),]|\([^()]*(?:\([^()]*\))*[^()]*\))+?)\s+([\d.]+)%,\s*transparent\)/gi, (all, col) => {
    const pct = parseFloat(/([\d.]+)%,\s*transparent\)$/i.exec(all)[1]);
    const c = parseColor(resolve(col));
    return c ? rgba([c[0], c[1], c[2], c[3] * (pct / 100)]) : all;
  });
  v = v.replace(/oklch\([^()]*\)/gi, (all) => {
    const c = parseColor(all);
    return c ? rgba(c) : all;
  });
  return v;
}

// --- the rewrite ---------------------------------------------------------------------------------
const plugin = {
  postcssPlugin: "karatv-old-engines",
  Once(root) {
    // 1. layers: keep the rules, in order, without the @layer wrapper
    root.walkAtRules("layer", (at) => (at.nodes ? at.replaceWith(at.nodes) : at.remove()));
    // 2. colour variables of the theme
    vars = {};
    root.walkDecls(/^--/, (d) => {
      const sel = d.parent?.selector ?? "";
      if (/(^|,)\s*(:root|:host|\.dark)/.test(sel) || sel === "*" || sel === "") vars[d.prop] = vars[d.prop] ?? d.value;
    });
    for (const k of Object.keys(vars)) vars[k] = fixColors(resolve(vars[k]));
    root.walkDecls((d) => {
      if (/oklch|color-mix/i.test(d.value)) d.value = fixColors(d.value);
    });
    // 3. "@supports (color: color-mix…)" / "(… lab …)" blocks are now plain colours: keep them
    root.walkAtRules("supports", (at) => {
      if (/color-mix|lab\(|oklch/i.test(at.params)) at.replaceWith(at.nodes ?? []);
    });
    // 4. translate / scale properties → one transform built from Tailwind's variables
    const T = "translate(var(--tw-translate-x, 0), var(--tw-translate-y, 0)) scale(var(--tw-scale-x, 1), var(--tw-scale-y, 1))";
    root.walkDecls(/^(translate|scale)$/, (d) => {
      if (d.value.includes("--tw-")) d.replaceWith({ prop: "transform", value: T });
      else if (d.prop === "translate") d.replaceWith({ prop: "transform", value: `translate(${d.value.split(/\s+/).join(", ")})` });
      else d.replaceWith({ prop: "transform", value: `scale(${d.value.split(/\s+/).join(", ")})` });
    });
    root.walkDecls(/^transition-property$/, (d) => {
      d.value = d.value.replace(/\btranslate\b|\bscale\b/g, "transform");
    });
  },
};

for (const f of readdirSync(dir).filter((x) => x.endsWith(".css"))) {
  const path = join(dir, f);
  const css = readFileSync(path, "utf8");
  const step1 = postcss([plugin]).process(css, { from: undefined }).css;
  const { code } = transform({ filename: f, code: Buffer.from(step1), minify: true, targets: browserslistToTargets(TARGET), errorRecovery: true });
  writeFileSync(path, code);
  const left = (s) => (code.toString().match(s) ?? []).length;
  console.log(`[old engines] ${f}: ${css.length} → ${code.length} bytes · left: @layer ${left(/@layer/g)}, oklch ${left(/oklch/g)}, color-mix ${left(/color-mix/g)}`);
}
