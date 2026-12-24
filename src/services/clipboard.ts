import { type TurboModule, TurboModuleRegistry } from "react-native";

// Copying a passage of the Bible (prompt 52), with React Native's own clipboard module: it is in every build of the app, so nothing
// is installed for it. It is looked for by its name, as wordCardShare.ts looks for Skia, because importing `Clipboard` from
// react-native warns that it will leave one day. When it has, this answers false and the caller opens the iPhone's share menu,
// which has a Copy of its own. The app only writes to the clipboard and never reads it.

interface ClipboardModule extends TurboModule {
  setString: (content: string) => void;
}

// True when the text is on the clipboard.
export function copyText(text: string): boolean {
  try {
    const clipboard = TurboModuleRegistry.get<ClipboardModule>("Clipboard");
    if (!clipboard) return false;
    clipboard.setString(text);
    return true;
  } catch {
    return false;
  }
}
