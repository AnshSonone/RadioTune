import { Capacitor, registerPlugin } from "@capacitor/core";

const BackgroundAudio = registerPlugin("BackgroundAudio");

function isNativeAndroid() {
  return (
    Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android"
  );
}

export async function startBackgroundAudio({ title, artist } = {}) {
  if (!isNativeAndroid()) return;
  try {
    await BackgroundAudio.start({
      title: title || "RadioTune",
      artist: artist || "",
    });
  } catch (error) {
    console.warn("Background audio start failed", error);
  }
}

export async function stopBackgroundAudio() {
  if (!isNativeAndroid()) return;
  try {
    await BackgroundAudio.stop();
  } catch (error) {
    console.warn("Background audio stop failed", error);
  }
}
