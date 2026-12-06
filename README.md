<p align="center">
    <img src="images/A-Eye Web Chat Assistant Icon.png" alt="A-Eye Logo" width="128">
    <h1 align="center">A-Eye Web Chat Assistant</h1>
</p>

<p align="center">
    <strong>Your AI-powered companion for a more accessible web.</strong>
</p>

<div align="center">

![Chrome Web Store](https://img.shields.io/chrome-web-store/v/cdjignhknhdkldbjijipaaamodpfjflp?style=for-the-badge)
![Chrome Web Store Users](https://img.shields.io/chrome-web-store/users/cdjignhknhdkldbjijipaaamodpfjflp?style=for-the-badge)

![Supports Windows](https://img.shields.io/badge/Supports-Windows-blue?style=for-the-badge)
![Supports macOS](https://img.shields.io/badge/Supports-macOS-lightgrey?style=for-the-badge)
![Supports Linux](https://img.shields.io/badge/Supports-Linux-green?style=for-the-badge)

![Supports Chrome](https://img.shields.io/badge/Supports-Chrome-blue?style=for-the-badge&logo=google-chrome)
![Supports Edge](https://img.shields.io/badge/Supports-Edge-green?style=for-the-badge&logo=microsoft-edge)

</div>

<p align="center">
    <a href="./README_zh.md"><strong>中文說明</strong></a>
</p>

---

## Overview

A-Eye is a free, open-source Chrome extension designed to make web browsing easier and more accessible, especially for users with visual impairments. Through intuitive AI chat, powerful screen analysis, and comprehensive voice control, it transforms how you interact with the web. You can freely choose between privacy-focused local AI services (Gemini Nano, Ollama and LM Studio) or cloud AI services (Vertex AI, OpenRouter and Cloudflare Workers AI).

A-Eye includes a browser AI agent that uses tool calling to inspect and read pages, navigate to URLs, click elements, enter text, and press supported keys in the authorized browser tab.

### Architecture

![A-Eye architecture overview](images/architecture/architecture_v6.png)

#### Tech Stack

- **Client-side:** React + TypeScript, WXT (Manifest V3), Vercel AI SDK, Zod, Gemini Nano (Chrome Prompt API)
- **Server-side:** Ollama, LM Studio, OpenRouter, Cloudflare Workers AI, optional Gemini proxy (API Gateway → Cloud Functions → Vertex AI)

## Key Features

-   **Browser AI Agent**: Use natural language to carry out browser tasks through AI tool calling.
-   **AI Screen Analysis**: Instantly understand webpage content by analyzing screenshots or full-page text with Gemini or local LLMs.
-   **Full Voice Control**: Use your voice to navigate, ask questions, and control the browser.
-   **Dual AI Modes**: Switch with a single click between powerful cloud AI and privacy-focused local AI.
-   **Browser Actions**: Ask the AI to navigate, read pages, click, type or use navigation keys. Requires a tool-capable model on Ollama, OpenRouter or Cloudflare Workers AI.
-   **Cross-Platform**: Works on any Windows, macOS, or Linux computer with Google Chrome.

## Getting Started

-   **Install the Extension**
    *   **Recommended**: Get it from the [Chrome Web Store](https://chromewebstore.google.com/detail/a-eye-web-chat-assistant/cdjignhknhdkldbjijipaaamodpfjflp).
    *   **Manual**: Download the source code and run `npm ci` and `npm run build` from the project root with Node.js 24 or later. In Chrome, go to `chrome://extensions`, enable "Developer mode", click "Load unpacked", and select the generated `.output/chrome-mv3` folder.


## Configuration: Setting Up Your AI

You must configure at least one AI mode to enable the extension.

### Local AI Setup

Ideal for privacy. All processing happens on your computer.

<details>
<summary><strong>Click here for Local AI setup instructions</strong></summary>

---

#### Ollama
1.  **Install [Ollama](https://ollama.com/)**.
2.  **Set CORS Permissions**: This allows the extension to talk to Ollama.
    *   **Windows**: Open CMD as Administrator and run `setx OLLAMA_ORIGINS "chrome-extension://*" /M`.
    *   **macOS/Linux**: Refer to Ollama's documentation for setting the `OLLAMA_ORIGINS` environment variable.
3.  **Restart Ollama** for the new settings to take effect.
4.  **Download a Model**: Open your terminal/CMD and run a command based on your GPU VRAM:
    *   **>= 6GB VRAM**: `ollama run gemma3:4b`
    *   **>= 10GB VRAM**: `ollama run gemma3:12b`
    *   **>= 20GB VRAM**: `ollama run gemma3:27b`
5.  In the extension's **Settings**, ensure "Local Model Name" matches the model you installed.

---

#### LM Studio
1.  **Install [LM Studio](https://lmstudio.ai/)**.
2.  **Download a Model**:
    *   In LM Studio, go to the 'Search' tab.
    *   Search for `google/gemma-3`.
    *   Choose the version suitable for your GPU's VRAM (e.g., `google/gemma-3-4b`) and click download.
3.  **Start the Local Server**:
    *   Go to LM Studio's 'Local Server' tab.
    *   Select the model you just downloaded.
    *   Click 'Start Server'.
4.  In the extension's **Settings**, ensure "LM Studio Model Name" matches the model path you used in LM Studio (e.g., `google/gemma-3-4b`).

---

#### Gemini Nano

For more details, see the [Gemini Nano API](https://developer.chrome.com/docs/ai/prompt-api).

Note: Gemini Nano's Multimodal capabilities are currently ONLY supported in [Chrome Canary](https://www.google.com/chrome/canary/).

1.  **Open `chrome://flags` and enable:**
    | Flag | Value to set |
    | :--- | :--- |
    | Prompt API for Gemini Nano | Enabled |
    | Prompt API for Gemini Nano with Multimodal Input | Enabled |
    | Enables optimization guide on device | Enabled BypassPerfRequirement |

2.  **Restart Chrome**
3.  **Open Console (F12) and trigger download with progress**:
    ```javascript
    const session = await LanguageModel.create({
      monitor(m) {
        m.addEventListener("downloadprogress", (e) => {
          console.log(`Downloaded ${Math.round(e.loaded * 100)}%`);
        });
      },
    });
    ```
4.  **Check API availability**
    ```javascript
    await LanguageModel.availability();
    ```
    Once the status changes from `'downloading'` to `'available'`, Gemini Nano is ready to use.

---

</details>

### Cloud AI Setup

Ideal for maximum power and performance.

<details>
<summary><strong>Click here for Cloud AI setup instructions</strong></summary>

---

#### OpenRouter API Key
1. Visit [OpenRouter Keys](https://openrouter.ai/keys) and create an API key.
2. In the extension's **Settings**, select **OpenRouter** under Cloud Service.
3. Paste the key into **OpenRouter API Key** and enter a model ID in **OpenRouter Model ID** (for example, `qwen/qwen3.5-9b`).
4. Optionally use **Test Tool Calling** to check whether the selected model supports sequential tool calls. Browser tasks do not require this test.

---
#### [Cloudflare Workers AI](https://www.cloudflare.com/products/workers-ai/)
1. Create a Cloudflare API token with Workers AI access and find your account ID.
2. In **Settings**, select **Cloudflare Workers AI** and enter your token, account ID and model ID.

---
#### Cloud Platform: Google Cloud Platform (Vertex AI)
For advanced users who want to manage their own GCP infrastructure. See the [A-Eye-Web-Chat-Assistant-Cloud-Infra](./gcp/) for detailed instructions.

---

</details>

## Commands & Shortcuts

| Action | Shortcut | Voice Command Examples |
| :--- | :--- | :--- |
| Open Side Panel | `Alt+Shift+Q` | - |
| Toggle AI Mode | `Alt+Shift+1` | - |
| Toggle Voice Input | `Alt+Shift+2` | - |
| Repeat Last Response | `Alt+Shift+3` | - |
| Capture Visible Area | - | "Take a screenshot" |
| Capture Full Page | - | "Take a scrolling screenshot" |
| Analyze Text Content | - | "Analyze content" |
| Clear Conversation | - | "Clear" |

## Privacy

A-Eye is built with privacy as a priority:
-   **No Data Collection**: The extension does not collect or transmit any personal data or browsing history to our servers.
-   **Secure Storage**: Your settings and API keys are stored only in your browser's local storage, inaccessible by websites.
-   **Local AI Option**: When using Local Mode, all data and AI processing remain entirely on your machine. Nothing is sent to the cloud.

## License

This project is licensed under the [MIT License](./LICENSE).
