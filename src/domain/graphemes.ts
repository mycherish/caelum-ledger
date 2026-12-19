const segmenter =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null

// 旧浏览器近似分组，覆盖旗帜、组合标记、肤色和 ZWJ 表情。
export function* graphemes(value: string): Generator<string> {
  if (segmenter) {
    for (const part of segmenter.segment(value)) yield part.segment
    return
  }
  for (const match of value.matchAll(
    /\p{Regional_Indicator}{2}|.[\p{M}\p{Emoji_Modifier}]*(?:\u200d.[\p{M}\p{Emoji_Modifier}]*)*/gsu,
  )) {
    yield match[0]
  }
}

export function visibleText(value: string): string {
  // 只保留连接表情的 ZWJ，去掉孤立格式符和不可见占位符。
  return value
    .replace(/\s+/gu, ' ')
    .replace(
      /(\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?(?:\u200d\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*|[0-9#*]\uFE0F\u20E3)|[\p{Cf}\p{Cc}\p{Default_Ignorable_Code_Point}]/gu,
      '$1',
    )
    .replace(/ +/g, ' ')
    .trim()
    .normalize('NFC')
}
