const key = (x) =>
  x.toLowerCase().trim().replace(/\s+/g, ' ').replace(/\?$/, '')
function answerPlan(questions, bank) {
  const lookup = new Map()
  for (const line of String(bank || '').split('\n')) {
    const [question, ...rest] = line.split('=>')
    const answer = rest.join('=>').trim()
    if (answer && key(question))
      lookup.set(key(question), lookup.has(key(question)) ? null : answer)
  }
  return questions
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)
    .map((question) => {
      const human =
        /captcha|one[- ]time|otp\b|mfa|password|security code|assessment|coding challenge|declar|attest|privacy|consent|agree|signature|certify|legal|terms|disability|ethnic|gender|veteran/i.test(
          question,
        )
      const answer = human ? null : lookup.get(key(question))
      return {
        question,
        answer: answer || '',
        status: human
          ? 'Human checkpoint'
          : answer
            ? 'Verified answer'
            : 'Review required',
      }
    })
}
module.exports = { answerPlan }
