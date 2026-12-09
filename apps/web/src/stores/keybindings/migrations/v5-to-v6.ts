import type { KeybindingConfig } from "@/types/keybinding";

interface V5State {
	keybindings: KeybindingConfig;
	isCustomized: boolean;
}

export function v5ToV6({ state }: { state: unknown }): unknown {
	const v5 = state as V5State;
	const keybindings = { ...v5.keybindings };

	// Give existing installs the new cheat-sheet hotkey unless the user
	// already bound something else to it.
	if (!keybindings["ctrl+/"]) {
		keybindings["ctrl+/"] = "show-keyboard-shortcuts";
	}

	return { ...v5, keybindings };
}
