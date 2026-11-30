import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cloudSelectionFromSettings, cloudSettingsFromSelection } from '../../src/features/settings/providerSelection.ts';

test('legacy Mistral selection is preserved so the UI can report it unsupported', () => {
  assert.equal(cloudSelectionFromSettings('mistral', 'direct'), 'mistral');
  assert.deepEqual(cloudSettingsFromSelection('mistral'), { cloudProvider: 'mistral' });
});

test('supported cloud service choices preserve the existing storage mapping', () => {
  for (const [choice, settings] of [
    ['gemini', { cloudProvider: 'gemini', cloudApiMethod: 'direct' }],
    ['gateway', { cloudProvider: 'gemini', cloudApiMethod: 'proxy' }],
  ]) {
    assert.deepEqual(cloudSettingsFromSelection(choice), settings);
    assert.equal(cloudSelectionFromSettings(settings.cloudProvider, settings.cloudApiMethod ?? 'proxy'), choice);
  }
  assert.deepEqual(cloudSettingsFromSelection(null), { cloudProvider: 'gemini', cloudApiMethod: 'direct' });
  assert.equal(cloudSelectionFromSettings('unknown', 'proxy'), 'unknown');
  assert.deepEqual(cloudSettingsFromSelection('unknown'), { cloudProvider: 'unknown' });
  assert.deepEqual(cloudSettingsFromSelection('openrouter'), { cloudProvider: 'openrouter' });
  assert.equal(cloudSelectionFromSettings('openrouter', 'direct'), 'openrouter');
});
