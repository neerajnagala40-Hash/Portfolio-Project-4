// User text used inside a RegExp must be escaped: "a.*" would otherwise match
// everything, and patterns like "(a+)+$" can make the regex engine run for
// seconds (ReDoS). After escaping, every character matches only itself.
export default function escapeRegex(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
