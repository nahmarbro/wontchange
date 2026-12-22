/** One question a day, the same for everyone, worked out from the UTC date. */
export const QUESTIONS = [
  "What's a hill you'll die on?", "What did you wear way too much of in middle school?", "What song would play when you walk into a room?",
  "What's the best thing you've ever thrifted?", "What trend needs to come back?", "What trend needs to stay gone?",
  "What's your most useless talent?", "What do you own that nobody else you know has?", "What's the worst haircut you've ever had?",
  "What's a movie you'll defend forever?", "What would your friends roast you for first?", "What's the last thing you changed your mind about?",
  "What's your 3 AM snack?", "What's one thing you'd never lend anyone?", "Who had the best style growing up?",
  "What's your go-to excuse for leaving early?", "What's a smell that takes you back?", "What's something everyone loves that you don't get?",
  "What's the pettiest thing you've ever done?", "What would you save first from your closet?", "What's a rule you made up for yourself?",
  "What's the best compliment you've ever gotten?", "What did you believe for way too long as a kid?", "What's your phone background right now, and why?",
  "What's a small thing that ruins your whole day?", "What's a small thing that fixes it?", "What's an outfit you still think about?",
  "What song are you embarrassed to love?", "What's something you'll never change?", "What are you better at than people think?",
] as const;

export const questionFor = (day: string) => QUESTIONS[Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000) % QUESTIONS.length]!;
