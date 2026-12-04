import { defaultApiSettings, settingsStorageKey } from '../features/settings/apiRoute.ts';
import { defaultPrompts, promptsStorageKey } from '../features/settings/prompts.ts';
import { defaultVoiceSettings, voiceSettingsStorageKey } from '../features/settings/languagesSettings.ts';
import { findElementsOnPage } from '../features/browser-agent/getElement.ts';
import { getPageDimensions } from './backgroundUtils.ts';
import { createAgentDispatcher } from './agentDispatcher.ts';

async function initializeDefaultSettings() {
  console.log('Checking and initializing default settings...');
  try {
    const keysToGet = [settingsStorageKey, promptsStorageKey, voiceSettingsStorageKey];
    const currentSettings = await chrome.storage.local.get(keysToGet);
    const settingsToSave: Record<string, unknown> = {};
    if (currentSettings[settingsStorageKey] === undefined) {
      settingsToSave[settingsStorageKey] = { ...defaultApiSettings, openRouterModelsMigrated: true };
      console.log('Initializing default API settings.');
    }
    const previous = currentSettings[settingsStorageKey];
    if (previous && typeof previous === 'object' && !('openRouterModelsMigrated' in previous)) {
      settingsToSave[settingsStorageKey] = { ...previous, openRouterModelName: defaultApiSettings.openRouterModelName, openRouterModelsMigrated: true };
    }
    if (previous && typeof previous === 'object' && ('cloudApiKey' in previous || ('cloudProvider' in previous && previous.cloudProvider === 'gemini' && (!('cloudApiMethod' in previous) || previous.cloudApiMethod !== 'proxy')))) {
      const settings: Record<string, unknown> = { ...(settingsToSave[settingsStorageKey] as Record<string, unknown> || previous) };
      delete settings.cloudApiKey;
      if (settings.cloudProvider === 'gemini' && settings.cloudApiMethod !== 'proxy') settings.cloudProvider = 'openrouter';
      settingsToSave[settingsStorageKey] = settings;
    }
    if (currentSettings[promptsStorageKey] === undefined) {
      settingsToSave[promptsStorageKey] = { ...defaultPrompts };
      console.log('Initializing default prompts.');
    }
    if (currentSettings[voiceSettingsStorageKey] === undefined) {
      settingsToSave[voiceSettingsStorageKey] = { ...defaultVoiceSettings };
      console.log('Initializing default voice settings.');
    }
    if (Object.keys(settingsToSave).length > 0) {
      await chrome.storage.local.set(settingsToSave);
      console.log('Default settings saved to chrome.storage.local.');
    } else {
      console.log('All settings already exist. No initialization needed.');
    }
  } catch (error) {
    console.error('Error initializing default settings:', error);
  }
}

export function registerBackgroundListeners() {
  const dispatchAgent = createAgentDispatcher({ extensionId: chrome.runtime.id, sidePanelUrl: chrome.runtime.getURL('sidepanel.html'), tabs: chrome.tabs, scripting: chrome.scripting });
  chrome.runtime.onInstalled.addListener(async (details) => {
    if (details.reason === 'install') {
      console.log('Extension installed. Initializing default settings...');
      await initializeDefaultSettings();
    } else if (details.reason === 'update') {
      console.log('Extension updated to version', chrome.runtime.getManifest().version);
      await initializeDefaultSettings();
    }
  });

  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

  chrome.commands.onCommand.addListener((command) => {
    console.log('Command received:', command);
    const commandActions: Record<string, { type: string }> = {
      'toggle-api-mode': { type: 'toggleApiMode' },
      'toggle-voice-input': { type: 'toggleVoiceInput' },
      'toggle-repeat': { type: 'toggleRepeat' },
    };
    if (commandActions[command]) {
      chrome.runtime.sendMessage(commandActions[command])
        .catch(error => {
          if (error.message.includes('Receiving end does not exist.')) {
            console.log(`Side panel not open or listening for command: ${command}`);
          } else {
            console.error(`Error sending command message ${command}:`, error);
          }
        });
    } else {
      console.log(`Unhandled command: ${command}`);
    }
  });

  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request && ['agentStart', 'agentExecute', 'agentCancel'].includes(request.type)) {
      dispatchAgent(request, sender).then(sendResponse, () => sendResponse({ ok: false, code: 'ACTION_FAILED', message: 'The request could not be completed.', retryable: false }));
      return true;
    }
    console.log(`Background received message type: ${request.type}`);

    if (request.type === 'findElements') {
      findElementsOnPage()
        .then(sendResponse)
        .catch(error => {
          console.error("Unexpected error calling findElementsOnPage:", error);
          sendResponse({ success: false, error: error.message });
        });
      return true;

    } else if (request.type === 'startScrollingScreenshot') {
      (async () => {
        try {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (tab && tab.id) {
            const dimensions = await getPageDimensions(tab.id);
            sendResponse({ dimensions: dimensions });
          } else {
            console.error('startScrollingScreenshot: No active tab found.');
            sendResponse({ error: 'No active tab found' });
          }
        } catch (error) {
          console.error('Error in startScrollingScreenshot handler:', error);
          sendResponse({ error: error instanceof Error ? error.message : 'Failed to get page dimensions' });
        }
      })();
      return true;
    }

    console.log(`Background received unhandled message type: ${request.type}`);
    return false;
  });

  console.log("A-Eye Background script loaded and listeners attached.");
}
