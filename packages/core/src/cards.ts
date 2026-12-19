// Card content: the text the card renderer draws when the video is
// muted by a feature. The renderer lands in commit 27; the content
// is defined here so the features that use it (clap-off, look-away)
// own their copy. Dark card, Signal Orange accent, white title.
export interface CardContent {
  title: string;
  subtitle: string;
}

export const CAMERA_OFF_CARD: CardContent = {
  title: 'Camera off',
  subtitle: 'Double-clap to turn the camera back on',
};

export const SHIELD_CARD: CardContent = {
  title: 'Shielded',
  subtitle: 'Palm up — the video is hidden until you lower your hand',
};

export const BRB_CARD: CardContent = {
  title: 'Be right back',
  subtitle: 'Looked away — the video returns when you face the camera',
};
