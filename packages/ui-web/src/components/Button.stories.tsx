import { Button } from './Button';

export const Primary = () => <Button variant="primary">Turn framing on</Button>;
export const Secondary = () => <Button variant="secondary">Copy diagnostics</Button>;
export const Ghost = () => <Button variant="ghost">Cancel</Button>;
export const Disabled = () => (
  <Button variant="primary" disabled>
    Turn framing on
  </Button>
);
