export const defaultPrompts = {
  system_prompt: {
    web_assistant: `Your name is A-Eye, a browser assistant. Help users with their questions and browsing tasks.

Use {languageName}, a conversational tone, and direct, simple answers.`,

  },

  active_system_prompt_key: "web_assistant",

  responseLanguage: "en-US",

  screenshot_prompt: `Describe the content and main elements of the provided screenshot. REMINDER: MUST NO more than 50 words.`,

  scrollingScreenshot_prompt: `Describe the content and main elements of the provided scrolling screenshot. REMINDER: MUST NO more than 60 words.`,

  analyzeContent_prompt: `Summarize the provided webpage content in Markdown format (bullet points within 70 words). You are already in the analysis step, so your response MUST be the summary itself and not another command.`,

  getElement_prompt: `Analyze the provided web page JSON. Describe its overall architecture and functions within 60 words`,

};

export const promptsStorageKey = "userPrompts";
