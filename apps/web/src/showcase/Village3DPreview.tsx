import { Village3DScreen } from "../features/village3d/Village3DScreen.js";

export function Village3DPreview() {
  return (
    <Village3DScreen
      playerName="Village preview"
      onExit={() => window.location.assign("/village-map")}
      onNavigate={(path) => window.location.assign(path)}
      featurePath="/village"
      featurePanel={null}
      onSignOut={() => undefined}
      onProfile={() => window.location.assign("/profile")}
    />
  );
}
