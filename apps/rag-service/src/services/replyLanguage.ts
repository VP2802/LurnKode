// Use the learner's prose; code identifiers and quoted source may be in another language.
export function replyLanguage(text: string): "vi" | "en" | undefined {
  const prose = text.normalize("NFC").toLowerCase()
    .replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`|"[^"\n]*"|“[^”\n]*”/gu, " ");
  const words = prose.match(/[\p{L}]+/gu) ?? [];
  const vi = words.filter(word =>
    /^(?:em|mình|bạn|thầy|giúp|chỉ|hàm|lệnh|lần|khi|nào|này|có|còn|vì|sao|vậy|gì|nếu|sau|trước|chạy|gọi|tại|đây|đó|của|không|được|trong|để|là|với|cho|tôi|giá|trị|điều|kiện|vòng|lặp)$/u.test(word));
  const en = words.filter(word =>
    /^(?:why|what|which|when|how|where|who|does|do|is|are|the|this|that|it|you|please|explain|summarize|can|with|and|then|will|should)$/u.test(word));
  if (/\b(?:tai sao|la gi|giai thich|bao nhieu|nhu the nao|chay the nao)\b/u.test(prose)) return "vi";
  if (en.length > vi.length) return "en";
  if (vi.length || /[ăđơưạ-ỹ]/u.test(prose)) return "vi";
  return undefined;
}
