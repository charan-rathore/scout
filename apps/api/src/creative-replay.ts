import type { StoryboardModel } from "@scout/creative";
import type { ProfileModel } from "@scout/onboarding";

/** Authored extraction for the bundled synthetic café, checked against its replay reviews. */
export const replayProfile: ProfileModel = {
  name: "replay:sample-business",
  async extract({ reviews }) {
    const themes = [
      { theme: "Filter coffee", sentiment: "positive", review: "The filter coffee here is the best I have had in Bangalore" },
      { theme: "Sunday queues", sentiment: "negative", review: "Waited forty minutes for a simple toast on Sunday morning" },
    ];
    return {
      offerings: ["Filter coffee", "Masala chai", "Ragi pancakes", "Avocado toast"],
      languages: ["English", "Hindi", "Kannada"],
      tone: "Warm and unhurried",
      customerVoice: themes.flatMap(({ theme, sentiment, review }) => {
        const match = reviews.find(({ text }) => text.startsWith(review));
        return match ? [{ theme, sentiment, quotes: [{ text: match.text }] }] : [];
      }),
    };
  },
};

/** Scripted directions, with citations taken from the profile and current investigation. */
export const replayStoryboard: StoryboardModel = {
  name: "replay:sample-storyboard",
  async write({ business, language, research, idea }) {
    const hindi = language === "hi-IN";
    const review = business.customerVoice[0]?.quotes[0];
    const evidence = research.evidence.find(({ snippet }) => snippet.trim().length >= 12);
    return {
      title: `Replay sample · ${business.name}`,
      hookOptions: [
        { lever: "guess what happens next", voiceover: hindi ? "बताइए, सबसे पहले क्या दिखेगा?" : "Guess what you see first?", visual: "A closed door from the street, a hand about to push it open." },
        { lever: "something held back", voiceover: hindi ? "अंदर की बात आख़िर में।" : "The best corner comes last.", visual: "A slow look past the counter that stops short of the far corner." },
      ],
      otherIdeas: [
        "Follow one cup from the counter to the table it ends up on.",
        "Two friends disagree at the door about what to order first.",
      ],
      shots: [
        {
          beat: "hook", seconds: 4, visual: "Open on the entrance. Cut from the street to the first close-up inside.",
          voiceover: hindi ? `चलिए, ${business.name} चलते हैं।` : `Come inside ${business.name}.`,
          onScreenText: business.name,
        },
        {
          beat: "product", seconds: 6, visual: `Show the offering in use. Creative direction: ${idea ?? research.question}`.slice(0, 400),
          voiceover: hindi ? "आराम से बैठिए। अपने लिए कुछ चुनिए।" : "Take a seat and find something for yourself.",
        },
        {
          beat: "proof", seconds: 6, visual: "Hold on a close-up while the review appears on screen.",
          voiceover: review ?? (hindi ? "इसे खुद आज़मा कर देखिए।" : "Come and try it for yourself."),
          claims: [
            ...(review ? [{ text: "A customer review quoted in this shot", source: "customer_voice", quote: review }] : []),
            ...(evidence ? [{ text: "Research reference for this shot", source: "evidence", evidenceId: evidence.id, quote: evidence.snippet.trim() }] : []),
          ],
        },
        {
          beat: "cta", seconds: 4, visual: "Finish on the storefront and business name. Leave the final frame readable.",
          voiceover: hindi ? "अगली बार पास हों, तो ज़रूर आइए।" : "Stop by the next time you’re in the neighbourhood.",
          onScreenText: hindi ? "ज़रूर आइए" : "Come visit",
        },
      ],
    };
  },
};
