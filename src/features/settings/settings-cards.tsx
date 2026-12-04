import { Fragment } from "react";
import {
  availableLanguages,
  availableResponseLanguages,
} from "./languagesSettings";
import { languageOptions } from "./languageOptions";
import { cloudVisibility, localVisibility } from "./serviceVisibility";
import { fieldValue, useOptions } from "./optionsContext";
import { ollamaModels, lmstudioModels, openRouterModels, cloudflareModels } from "./modelChoices";

type ServiceOption = { id: string; value: string; label: string };
const geminiModels = ["gemini-2.5-flash"];

function ModelOptions({ groups }: { groups: Record<string, string[]> }) {
  return (
    <>
      {Object.entries(groups).map(([label, values]) => (
        <optgroup key={label} label={label}>
          {values.map((value) => (
            <option key={value} value={value}>
              {value === '@cf/google/gemma-4-26b-a4b-it' ? 'Default: google/gemma-4-26b-a4b-it' : value}
            </option>
          ))}
        </optgroup>
      ))}
      <optgroup label="Custom">
        <option value="custom">Custom</option>
      </optgroup>
    </>
  );
}

function ServiceSelector({
  name,
  options,
  value: selectedValue,
  onChange,
}: {
  name: string;
  options: ServiceOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="segmented-control">
      {options.map(({ id, value, label }) => (
        <Fragment key={id}>
          <input
            type="radio"
            id={id}
            name={name}
            value={value}
            checked={value === selectedValue}
            onChange={() => onChange(value)}
          />
          <label htmlFor={id}>{label}</label>
        </Fragment>
      ))}
    </div>
  );
}

export function CloudSettings() {
  const data = useOptions();
  const visible = cloudVisibility(data.cloud);
  const savedGeminiModel = fieldValue(data, "settings", "cloudModelName");
  return (
    <>
      <h2>Cloud AI Settings</h2>
      <div>
        <div className="form-group">
          <label>Cloud Service</label>
          <ServiceSelector
            name="cloudSelection"
            value={data.cloud}
            onChange={data.setCloud}
            options={[
              {
                id: "cloud-select-gateway",
                value: "gateway",
                label: "Vertex AI",
              },
              { id: "cloud-select-cloudflare", value: "cloudflare", label: "Cloudflare Workers AI" },
              {
                id: "cloud-select-openrouter",
                value: "openrouter",
                label: "OpenRouter",
              },
            ]}
          />
        </div>
        {!["gateway", "openrouter", "cloudflare"].includes(data.cloud) && (
          <p>
            Previously selected cloud service is no longer supported. Select a
            service to continue.
          </p>
        )}
        <div id="cloud-settings-container">
          <div
            id="proxy-url-container"
            className={`form-group${visible.gateway ? "" : " hidden"}`}
          >
            <label htmlFor="cloud-proxy-url-input">API Gateway Endpoint</label>
            <input
              type="text"
              id="cloud-proxy-url-input"
              data-storage-key="cloudProxyUrl"
              data-storage-type="settings"
              defaultValue={fieldValue(data, "settings", "cloudProxyUrl")}
              placeholder="Enter your API Gateway Endpoint here"
            />
          </div>
          <div
            id="gcp-api-key-container"
            className={`form-group${visible.gateway ? "" : " hidden"}`}
          >
            <label htmlFor="gcp-api-key-input">GCP API Key</label>
            <input
              type="password"
              id="gcp-api-key-input"
              data-storage-key="gcpApiKey"
              data-storage-type="settings"
              defaultValue={fieldValue(data, "settings", "gcpApiKey")}
              placeholder="Enter your GCP API Key"
            />
          </div>
          <div
            id="openrouter-api-key-container"
            className={`form-group${visible.openRouter ? "" : " hidden"}`}
          >
            <label htmlFor="openrouter-api-key-input">OpenRouter API Key</label>
            <input
              type="password"
              id="openrouter-api-key-input"
              data-storage-key="openRouterApiKey"
              data-storage-type="settings"
              defaultValue={fieldValue(data, "settings", "openRouterApiKey")}
              placeholder="Enter your OpenRouter API Key"
            />
          </div>
          <div
            id="openrouter-model-container"
            className={`form-group${visible.openRouter ? "" : " hidden"}`}
          >
            <label htmlFor="openrouter-model-name-select">
              OpenRouter Model ID
            </label>
            <select
              id="openrouter-model-name-select"
              data-storage-key="openRouterModelName"
              data-storage-type="settings"
              defaultValue={data.openRouterCustom ? "custom" : fieldValue(data, "settings", "openRouterModelName")}
              onChange={(event) => data.setOpenRouterCustom(event.currentTarget.value === "custom")}
            >
              <ModelOptions groups={openRouterModels} />
            </select>
            <div id="custom-openrouter-model-container" className={data.openRouterCustom ? "" : "hidden"}>
              <input
                type="text"
                id="custom-openrouter-model-input"
                aria-label="Custom OpenRouter Model ID"
                defaultValue={data.openRouterCustom ? fieldValue(data, "settings", "openRouterModelName") : ""}
                placeholder="provider/model-name"
              />
            </div>
          </div>
          <div className={`form-group${visible.cloudflare ? "" : " hidden"}`}>
            <label htmlFor="cloudflare-auth-token-input">Cloudflare Auth Token</label>
            <input type="password" id="cloudflare-auth-token-input" data-storage-key="cloudflareAuthToken" data-storage-type="settings" defaultValue={fieldValue(data, "settings", "cloudflareAuthToken")} />
          </div>
          <div className={`form-group${visible.cloudflare ? "" : " hidden"}`}>
            <label htmlFor="cloudflare-account-id-input">Cloudflare Account ID</label>
            <input type="text" id="cloudflare-account-id-input" data-storage-key="cloudflareAccountId" data-storage-type="settings" defaultValue={fieldValue(data, "settings", "cloudflareAccountId")} />
          </div>
          <div className={`form-group${visible.cloudflare ? "" : " hidden"}`}>
            <label htmlFor="cloudflare-model-name-select">Cloudflare Model ID</label>
            <select id="cloudflare-model-name-select" data-storage-key="cloudflareModelName" data-storage-type="settings" defaultValue={data.cloudflareCustom ? "custom" : fieldValue(data, "settings", "cloudflareModelName")} onChange={(event) => data.setCloudflareCustom(event.currentTarget.value === "custom")}>
              <ModelOptions groups={cloudflareModels} />
            </select>
            <div className={data.cloudflareCustom ? "" : "hidden"}>
              <input type="text" id="custom-cloudflare-model-input" aria-label="Custom Cloudflare Model ID" defaultValue={data.cloudflareCustom ? fieldValue(data, "settings", "cloudflareModelName") : ""} placeholder="@cf/provider/model-name" />
            </div>
          </div>
          <div
            id="gemini-model-container"
            className={`form-group${visible.geminiModel ? "" : " hidden"}`}
          >
            <label htmlFor="cloud-model-name-input">Gemini Model Name</label>
            <select
              id="cloud-model-name-input"
              data-storage-key="cloudModelName"
              data-storage-type="settings"
              defaultValue={savedGeminiModel}
            >
              {savedGeminiModel && !geminiModels.includes(savedGeminiModel) && (
                <option value={savedGeminiModel}>
                  {savedGeminiModel} (saved)
                </option>
              )}
              {geminiModels.map((model) => (
                <option key={model} value={model}>
                  {model}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </>
  );
}

export function LocalSettings() {
  const data = useOptions();
  const visible = localVisibility(data.local);
  return (
    <>
      <h2>Local AI Settings</h2>
      <div>
        <div className="form-group">
          <label>Local AI Service</label>
          <ServiceSelector
            name="localApiModeSelection"
            value={data.local}
            onChange={data.setLocal}
            options={[
              { id: "local-select-ollama", value: "ollama", label: "Ollama" },
              {
                id: "local-select-lmstudio",
                value: "lmstudio",
                label: "LM Studio",
              },
              {
                id: "local-select-gemini-nano",
                value: "gemini-nano",
                label: "Gemini Nano",
              },
            ]}
          />
        </div>
        {!["ollama", "lmstudio", "gemini-nano"].includes(data.local) && (
          <p>
            Previously selected local service is no longer supported. Select a
            service to continue.
          </p>
        )}
        <div
          id="ollama-model-container"
          className={visible.ollama ? "" : "hidden"}
        >
          <div className="form-group">
            <label htmlFor="ollama-model-name-select">Model Name</label>
            <select
              id="ollama-model-name-select"
              data-storage-key="localMultimodalModel"
              data-storage-type="settings"
              defaultValue={
                data.ollamaCustom
                  ? "custom"
                  : fieldValue(data, "settings", "localMultimodalModel")
              }
              onChange={(event) =>
                data.setOllamaCustom(event.currentTarget.value === "custom")
              }
            >
              <ModelOptions groups={ollamaModels} />
            </select>
          </div>
          <div
            id="custom-ollama-model-container"
            className={`form-group${data.ollamaCustom ? "" : " hidden"}`}
          >
            <input
              type="text"
              id="custom-ollama-model-input"
              defaultValue={
                data.ollamaCustom
                  ? fieldValue(data, "settings", "localMultimodalModel")
                  : ""
              }
              placeholder="Enter custom Ollama model name"
            />
          </div>
        </div>
        <div
          id="lmstudio-model-container"
          className={visible.lmstudio ? "" : "hidden"}
        >
          <div className="form-group">
            <label htmlFor="lmstudio-model-name-select">
              Model Name
            </label>
            <select
              id="lmstudio-model-name-select"
              data-storage-key="lmstudioModelName"
              data-storage-type="settings"
              defaultValue={
                data.lmstudioCustom
                  ? "custom"
                  : fieldValue(data, "settings", "lmstudioModelName")
              }
              onChange={(event) =>
                data.setLmstudioCustom(event.currentTarget.value === "custom")
              }
            >
              <ModelOptions groups={lmstudioModels} />
            </select>
          </div>
          <div
            id="custom-lmstudio-model-container"
            className={`form-group${data.lmstudioCustom ? "" : " hidden"}`}
          >
            <input
              type="text"
              id="custom-lmstudio-model-input"
              defaultValue={
                data.lmstudioCustom
                  ? fieldValue(data, "settings", "lmstudioModelName")
                  : ""
              }
              placeholder="Enter custom LM Studio model name"
            />
          </div>
        </div>
      </div>
    </>
  );
}

export function Preferences() {
  const data = useOptions();
  return (
    <>
      <h2>Preferences</h2>
      <div>
        <div className="llm-preferences form-group">
          <label htmlFor="response-language-select">AI Response Language</label>
          <select
            id="response-language-select"
            data-storage-key="responseLanguage"
            data-storage-type="prompts"
            defaultValue={fieldValue(data, "prompts", "responseLanguage")}
          >
            {languageOptions(availableResponseLanguages)}
          </select>
        </div>

        <hr className="preferences-divider" />

        <div className="voice-preferences form-group">
          <label htmlFor="stt-language-select">Voice Input Language</label>
          <select
            id="stt-language-select"
            data-storage-key="sttLanguage"
            data-storage-type="voice"
            defaultValue={fieldValue(data, "voice", "sttLanguage")}
          >
            {languageOptions(availableLanguages)}
          </select>
        </div>
        <div className="voice-preferences form-group">
          <label htmlFor="tts-voice-select">Voice Output Language</label>
          <select
            id="tts-voice-select"
            data-storage-key="ttsVoiceName"
            data-storage-type="voice"
            value={data.selectedVoice}
            disabled={!data.voices.length}
            onChange={(event) =>
              data.setSelectedVoice(event.currentTarget.value)
            }
          >
            <option value="">
              {data.voices.length
                ? "-- Select a Voice --"
                : "No voices available"}
            </option>
            {data.voices.map((voice) => (
              <option key={voice.name} value={voice.name}>
                {voice.name} ({voice.lang}){voice.default ? " [Default]" : ""}
              </option>
            ))}
          </select>
        </div>
      </div>
    </>
  );
}
