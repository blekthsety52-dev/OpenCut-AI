"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
	type KeyboardShortcut,
	useKeyboardShortcutsHelp,
} from "@/hooks/use-keyboard-shortcuts-help";
import { useKeybindingsStore } from "@/stores/keybindings-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";

export function ShortcutsDialog({
	isOpen,
	onOpenChange,
}: {
	isOpen: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const [recordingShortcut, setRecordingShortcut] =
		useState<KeyboardShortcut | null>(null);
	const [search, setSearch] = useState("");
	const fileInputRef = useRef<HTMLInputElement>(null);

	const {
		updateKeybinding,
		removeKeybinding,
		getKeybindingString,
		validateKeybinding,
		getKeybindingsForAction,
		exportKeybindings,
		importKeybindings,
		setIsRecording,
		resetToDefaults,
		isRecording,
	} = useKeybindingsStore();

	const { shortcuts } = useKeyboardShortcutsHelp();

	const filteredShortcuts = useMemo(() => {
		const query = search.trim().toLowerCase();
		if (!query) return shortcuts;
		return shortcuts.filter(
			(shortcut) =>
				shortcut.description.toLowerCase().includes(query) ||
				shortcut.category.toLowerCase().includes(query) ||
				shortcut.keys.some((key) => key.toLowerCase().includes(query)),
		);
	}, [shortcuts, search]);

	const categories = Array.from(
		new Set(filteredShortcuts.map((s) => s.category)),
	);

	useEffect(() => {
		if (!isOpen) {
			setSearch("");
			setRecordingShortcut(null);
			setIsRecording(false);
		}
	}, [isOpen, setIsRecording]);

	useEffect(() => {
		if (!isRecording || !recordingShortcut) return;

		const handleKeyDown = (e: KeyboardEvent) => {
			e.preventDefault();
			e.stopPropagation();

			const keyString = getKeybindingString(e);
			if (keyString) {
				const conflict = validateKeybinding(
					keyString,
					recordingShortcut.action,
				);
				if (conflict) {
					toast.error(
						`Key "${keyString}" is already bound to "${conflict.existingAction}"`,
					);
					setRecordingShortcut(null);
					return;
				}

				const oldKeys = getKeybindingsForAction(recordingShortcut.action);
				for (const key of oldKeys) {
					removeKeybinding(key);
				}

				updateKeybinding(keyString, recordingShortcut.action);

				setIsRecording(false);
				setRecordingShortcut(null);
			}
		};

		const handleClickOutside = () => {
			setRecordingShortcut(null);
			setIsRecording(false);
		};

		document.addEventListener("keydown", handleKeyDown);
		document.addEventListener("click", handleClickOutside);

		return () => {
			document.removeEventListener("keydown", handleKeyDown);
			document.removeEventListener("click", handleClickOutside);
		};
	}, [
		recordingShortcut,
		getKeybindingString,
		updateKeybinding,
		removeKeybinding,
		validateKeybinding,
		getKeybindingsForAction,
		setIsRecording,
		isRecording,
	]);

	const handleStartRecording = (shortcut: KeyboardShortcut) => {
		setRecordingShortcut(shortcut);
		setIsRecording(true);
	};

	const handleUnbind = (shortcut: KeyboardShortcut) => {
		for (const key of getKeybindingsForAction(shortcut.action)) {
			removeKeybinding(key);
		}
		toast.success(`Shortcut removed for "${shortcut.description}"`);
	};

	const handleExport = () => {
		const config = exportKeybindings();
		const blob = new Blob([JSON.stringify(config, null, 2)], {
			type: "application/json",
		});
		const url = URL.createObjectURL(blob);
		const anchor = document.createElement("a");
		anchor.href = url;
		anchor.download = "opencut-keybindings.json";
		anchor.click();
		URL.revokeObjectURL(url);
	};

	const handleImportFile = async (file: File) => {
		try {
			const text = await file.text();
			const config = JSON.parse(text);
			if (
				typeof config !== "object" ||
				config === null ||
				Array.isArray(config)
			) {
				throw new Error("Invalid keybindings file");
			}
			importKeybindings(config);
			toast.success("Keybindings imported");
		} catch (error) {
			toast.error("Import failed", {
				description: error instanceof Error ? error.message : "Invalid file",
			});
		}
	};

	return (
		<Dialog open={isOpen} onOpenChange={onOpenChange}>
			<DialogContent className="flex max-h-[80vh] max-w-2xl flex-col p-0">
				<DialogHeader>
					<DialogTitle>Keyboard shortcuts</DialogTitle>
				</DialogHeader>

				<div className="px-6 pb-2">
					<Input
						value={search}
						onChange={(e) => setSearch(e.target.value)}
						placeholder="Search shortcuts…"
						className="h-8 text-sm"
					/>
				</div>

				<DialogBody className="scrollbar-thin flex-grow overflow-y-auto">
					<div className="flex flex-col gap-6 px-6 pb-4">
						{categories.length === 0 && (
							<p className="py-8 text-center text-sm text-muted-foreground">
								No shortcuts match &quot;{search}&quot;
							</p>
						)}
						{categories.map((category) => (
							<div key={category} className="flex flex-col gap-1">
								<h3 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
									{category}
								</h3>
								<div className="flex flex-col gap-1">
									{filteredShortcuts
										.filter((shortcut) => shortcut.category === category)
										.map((shortcut) => (
											<ShortcutItem
												key={shortcut.action}
												shortcut={shortcut}
												isRecording={
													shortcut.action === recordingShortcut?.action
												}
												onStartRecording={() => handleStartRecording(shortcut)}
												onUnbind={() => handleUnbind(shortcut)}
											/>
										))}
								</div>
							</div>
						))}
					</div>
				</DialogBody>
				<DialogFooter className="flex-row items-center justify-between sm:justify-between">
					<div className="flex items-center gap-2">
						<Button variant="outline" size="sm" onClick={handleExport}>
							Export
						</Button>
						<Button
							variant="outline"
							size="sm"
							onClick={() => fileInputRef.current?.click()}
						>
							Import
						</Button>
						<input
							ref={fileInputRef}
							type="file"
							accept="application/json"
							className="hidden"
							onChange={(e) => {
								const file = e.target.files?.[0];
								if (file) handleImportFile(file);
								e.target.value = "";
							}}
						/>
					</div>
					<Button variant="destructive" onClick={resetToDefaults}>
						Reset to default
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

function ShortcutItem({
	shortcut,
	isRecording,
	onStartRecording,
	onUnbind,
}: {
	shortcut: KeyboardShortcut;
	isRecording: boolean;
	onStartRecording: (params: { shortcut: KeyboardShortcut }) => void;
	onUnbind: () => void;
}) {
	const displayKeys = shortcut.keys.filter((key: string) => {
		if (
			key.includes("Cmd") &&
			shortcut.keys.includes(key.replace("Cmd", "Ctrl"))
		)
			return false;

		return true;
	});

	return (
		<div className="flex items-center justify-between">
			<div className="flex items-center gap-3">
				{shortcut.icon && (
					<div className="text-muted-foreground">{shortcut.icon}</div>
				)}
				<span className="text-sm">{shortcut.description}</span>
			</div>
			<div className="flex items-center gap-2">
				{displayKeys.length === 0 ? (
					<Button
						variant="outline"
						size="sm"
						onClick={() => onStartRecording({ shortcut })}
						className="text-muted-foreground border-dashed"
						title="Click to assign a shortcut"
					>
						{isRecording ? "Press keys…" : "Unbound"}
					</Button>
				) : (
					<>
						{displayKeys.map((key: string, index: number) => (
							<div key={key} className="flex items-center gap-2">
								<div className="flex items-center gap-1">
									{key.split("+").map((keyPart: string, partIndex: number) => {
										const keyId = `${shortcut.id}-${index}-${partIndex}`;
										return (
											<EditableShortcutKey
												key={keyId}
												isRecording={isRecording}
												onStartRecording={() => onStartRecording({ shortcut })}
											>
												{keyPart}
											</EditableShortcutKey>
										);
									})}
								</div>
								{index < displayKeys.length - 1 && (
									<span className="text-muted-foreground text-xs">or</span>
								)}
							</div>
						))}
						<Button
							variant="ghost"
							size="sm"
							onClick={onUnbind}
							className="text-muted-foreground hover:text-destructive h-6 px-1.5 text-xs"
							title="Remove all shortcuts for this action"
						>
							×
						</Button>
					</>
				)}
			</div>
		</div>
	);
}

function EditableShortcutKey({
	children,
	isRecording,
	onStartRecording,
}: {
	children: React.ReactNode;
	isRecording: boolean;
	onStartRecording: () => void;
}) {
	const handleClick = (e: React.MouseEvent) => {
		e.preventDefault();
		e.stopPropagation();
		onStartRecording();
	};

	return (
		<Button
			variant="outline"
			size="sm"
			onClick={handleClick}
			title={
				isRecording ? "Press any key combination..." : "Click to edit shortcut"
			}
		>
			{children}
		</Button>
	);
}
