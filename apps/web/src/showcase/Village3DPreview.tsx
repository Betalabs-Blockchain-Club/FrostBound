import { Village3DScreen } from "../features/village3d/Village3DScreen.js";

export function Village3DPreview() {
  return (
    <Village3DScreen
      onExit={() => window.location.assign("/village-map")}
      onNavigate={(path) => window.location.assign(path)}
    />
  );
}
