// Per-site profiles for the camera wrap. The wrap itself is
// site-agnostic — it patches getUserMedia, so it works anywhere the
// webcam opens — but each call site has its own quirks: what it
// requests, what it caps at, and how it re-acquires the camera.
// This is the one place those live, so a site fix is a profile edit,
// never a change to the wrap.
export interface SiteProfile {
  /** Display name for the docs and the popup. */
  name: string;
  /** The tallest output the site can use. Zoom and Teams both cap
   *  their video at 720p, so a taller output would only be downscaled
   *  again by the site. */
  maxOutputHeight: number;
  /** What the smoke test must check on this site. */
  smokeNotes: string;
}

const PROFILES: Array<{ hosts: string[]; profile: SiteProfile }> = [
  {
    hosts: ['meet.google.com'],
    profile: {
      name: 'Google Meet',
      maxOutputHeight: 720,
      smokeNotes: 'Join a Meet; framing follows the face; the camera toggle re-acquires and re-frames.',
    },
  },
  {
    hosts: ['zoom.us', 'app.zoom.us'],
    profile: {
      name: 'Zoom',
      maxOutputHeight: 720,
      smokeNotes:
        'Join zoom.us/test. The video toggle stops and re-acquires the camera — the wrap must re-frame the new track. The settings video preview opens a second acquisition on the same camera; both streams stay live.',
    },
  },
  {
    hosts: ['teams.microsoft.com', 'teams.live.com'],
    profile: {
      name: 'Microsoft Teams',
      maxOutputHeight: 720,
      smokeNotes:
        'Pre-join preview, then join. Mute/unmute and device switch both re-acquire the camera — the wrap must re-frame each new track without breaking the call.',
    },
  },
  {
    hosts: ['messenger.com', 'facebook.com'],
    profile: {
      name: 'Messenger',
      maxOutputHeight: 720,
      smokeNotes: 'Start a video call; framing follows the face.',
    },
  },
  {
    hosts: ['web.whatsapp.com'],
    profile: {
      name: 'WhatsApp Web',
      maxOutputHeight: 720,
      smokeNotes: 'Start a video call; framing follows the face.',
    },
  },
  {
    hosts: ['ometv.tv', 'omegle.com'],
    profile: {
      name: 'OmeTV',
      maxOutputHeight: 720,
      smokeNotes: 'The camera opens on connect; framing follows the face.',
    },
  },
];

export function profileForHostname(hostname: string): SiteProfile {
  const host = hostname.toLowerCase();
  for (const { hosts, profile } of PROFILES) {
    if (hosts.some((h) => host === h || host.endsWith(`.${h}`))) return profile;
  }
  return {
    name: 'Other site',
    maxOutputHeight: 720,
    smokeNotes: 'Any site that opens the webcam — the wrap is site-agnostic.',
  };
}
