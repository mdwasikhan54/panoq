import { describe, expect, it } from 'vitest';
import { profileForHostname } from './site-compat';

describe('profileForHostname', () => {
  it('matches Meet, Zoom and Teams by exact host', () => {
    expect(profileForHostname('meet.google.com').name).toBe('Google Meet');
    expect(profileForHostname('zoom.us').name).toBe('Zoom');
    expect(profileForHostname('teams.microsoft.com').name).toBe('Microsoft Teams');
  });

  it('matches subdomains', () => {
    expect(profileForHostname('app.zoom.us').name).toBe('Zoom');
    expect(profileForHostname('www.messenger.com').name).toBe('Messenger');
  });

  it('is case-insensitive and falls back to the generic profile', () => {
    expect(profileForHostname('MEET.GOOGLE.COM').name).toBe('Google Meet');
    expect(profileForHostname('example.com').name).toBe('Other site');
    expect(profileForHostname('example.com').maxOutputHeight).toBe(720);
  });

  it('caps every known site at 720p', () => {
    for (const host of [
      'meet.google.com',
      'zoom.us',
      'teams.microsoft.com',
      'messenger.com',
      'web.whatsapp.com',
      'ometv.tv',
    ]) {
      expect(profileForHostname(host).maxOutputHeight).toBe(720);
    }
  });
});
