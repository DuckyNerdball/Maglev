import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Linking, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { maglevEngine, type DebridJob, type DebridJobFile, type DownloadSnapshot } from 'maglev-engine';
import { useTheme } from '../../context/ThemeContext';
import { PixelIcon } from '../../components/PixelIcon';
import { useEngineActions, useEngineTelemetry } from '../../context/EngineContext';
import { ThemeColors, spacing, type } from '../../constants/theme';
import { formatBytes } from '../../constants/format';
import { haptic } from '../../constants/haptics';
import { Banner, Button, ButtonPair, EmptyBlock, IconButton, ListRow, LongName, Screen, SectionHeader, Sheet } from '../../components/ui';
import { toneColor } from '../../components/transfers/StatusLine';
import { ProgressBadge, ProgressCard } from '../../components/detail/ProgressCard';
import { AddFileRow } from '../../components/add/AddFileRow';
import { FilesBar } from '../../components/files/FilesBar';
import { FolderRow, folderLine, folderSpoken } from '../../components/files/FolderRow';
import { UpRow } from '../../components/files/UpRow';
import { useFileBrowser } from '../../components/files/useFileBrowser';
import { dirName, tickState, tickTotals, toggleFiles, type FileRow, type TreeFile } from '../../utils/fileTree';
import { addTorrentSpaceCopy, folderViewCopy } from '../../constants/copy';
import { useArrival } from '../../components/ui/ArrivalSlide';
import { DeleteSheet } from '../../components/transfers/DeleteSheet';
import { afterSheetCloses } from '../../components/browser/FloatingSheet';
import { useDebridActions } from '../../components/debrid/useDebridActions';
import { useLiveBlockContext } from '../../utils/blocks/useActiveBlocks';
import type { BlockContext } from '../../utils/blocks/reasons';
import { useDebridAccounts } from '../../utils/debridAccounts';
import { downloadProgress, downloadStatus } from '../../utils/downloadCopy';
import {
  DEBRID_SITES,
  debridActionLabel,
  debridDetailCopy as copy,
  debridErrorCopy,
  debridFailText,
  debridRemoveNote,
  debridRowCopy,
  type DebridRowActionKind,
} from '../../utils/debridCopy';
import {
  debridActions,
  debridArchiveLine,
  debridBar,
  debridProgress,
  debridStatus,
  debridTotals,
  type DebridRow,
} from '../../components/transfers/model';
import { formatEta } from '../../utils/rates';

/** The code a stopped phase reads when Rust sent none. */
const PHASE_CODE: Partial<Record<DebridJob['phase'], string>> = { limit: 'DEBRID_LIMIT', sign_in: 'DEBRID_SIGN_IN', failed: 'DEBRID_FAILED' };

/**
 * The page of one torrent sent to a debrid service. Everything comes from the job in the engine's snapshot and the link
 * downloads it started; the handlers are `useDebridActions`.
 */
export default function DebridScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  // The size cap is only named for an account on its Free plan.
  const { accounts: debridAccounts } = useDebridAccounts();
  const { debridJobs, downloads, listsLive } = useEngineTelemetry();
  const { showNotice } = useEngineActions();
  const actions = useDebridActions();
  const blockCtx = useLiveBlockContext();

  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<any>(null);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  // Ticks are the files' places in the service's list; they become path keys only when sent.
  const [picked, setPicked] = useState<ReadonlySet<number>>(() => new Set());

  const job = useMemo(() => debridJobs.find((j) => j.id === id && j.phase !== 'cancelled') ?? null, [debridJobs, id]);
  const row = useMemo<DebridRow | null>(
    () => (job ? { job, children: downloads.filter((d) => d.debridJobId === job.id) } : null),
    [job, downloads],
  );
  const choosing = job?.phase === 'choose';
  const treeFiles = useMemo<TreeFile[]>(() => (job ? job.files.map((f, i) => ({ index: i, path: f.path, length: f.size ?? 0 })) : []), [job]);
  const browser = useFileBrowser(treeFiles, choosing);
  // The file list slides in as it arrives, like the one on Add a torrent.
  const fresh = useArrival(choosing && (job?.files.length ?? 0) > 0);

  // Every file starts picked: "Download all" is one tap, and the user takes away what they don't want.
  const choiceKey = choosing ? `${job?.id}:${job?.files.map((f) => f.key).join('|')}` : '';
  useEffect(() => {
    if (!choiceKey || !job) return;
    setPicked(new Set(job.files.map((_, i) => i)));
    // The list is the job's own; it changes only when the service sends a different one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choiceKey]);

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);

  const openChild = useCallback((childId: string) => router.push({ pathname: '/download/[id]', params: { id: childId } }), [router]);

  const toggleFile = useCallback((index: number, next: boolean) => {
    setPicked((prev) => {
      const out = new Set(prev);
      if (next) out.add(index);
      else out.delete(index);
      return out;
    });
  }, []);
  const toggleVisible = useCallback(() => {
    haptic('select');
    setPicked((prev) => toggleFiles(prev, browser.view.visible));
  }, [browser.view.visible]);
  const toggleFolder = useCallback((files: readonly { index: number }[]) => {
    haptic('select');
    setPicked((prev) => toggleFiles(prev, files));
  }, []);

  const startChosen = useCallback(async () => {
    if (!job || picked.size === 0 || busy) return;
    setBusy(true);
    const all = picked.size === job.files.length;
    const res = await maglevEngine.debridChooseFiles(job.id, all ? 'all' : job.files.filter((_, i) => picked.has(i)).map((f) => f.key));
    setBusy(false);
    if (!res.ok) showNotice({ message: debridFailText(res.code, job.service) });
  }, [job, picked, busy, showNotice]);

  const copyMagnet = useCallback(async () => {
    if (!job) return;
    setMoreOpen(false);
    const magnet = await actions.magnet(job.id);
    if (!magnet) {
      showNotice({ message: copy.magnetFailed }, 2500);
      return;
    }
    try {
      await Clipboard.setStringAsync(magnet);
      haptic('done');
      showNotice({ message: copy.magnetCopied }, 2500);
    } catch {
      showNotice({ message: copy.magnetFailed }, 2500);
    }
  }, [job, actions, showNotice]);

  const run = useCallback(
    async (kind: DebridRowActionKind) => {
      if (!row || busy) return;
      if (kind === 'remove') {
        haptic('warn');
        setRemoveOpen(true);
        return;
      }
      setBusy(true);
      const ok = await actions.run(row, kind);
      setBusy(false);
      // Handing the torrent to Maglev ends the job: its page has nothing left to show.
      if (ok && kind === 'maglev') goBack();
    },
    [row, busy, actions, goBack],
  );

  // A cold start from a notification lands here before the engine's first list: wait for it rather than say "gone".
  if (id && !job && !listsLive) {
    return (
      <Screen title="Transfer" onBack={goBack}>
        <Text style={[styles.hint, styles.content]}>{copy.loading}</Text>
      </Screen>
    );
  }

  if (!id || !job || !row) {
    return (
      <Screen title="Transfer" onBack={goBack}>
        <EmptyBlock icon="warning" error title={copy.missingTitle} body={copy.missingBody} primary={{ label: copy.back, onPress: goBack }} />
      </Screen>
    );
  }

  const svc = job.service;
  const totals = debridTotals(job, row.children);
  const etaLabel = formatEta(job.phase === 'downloading' ? totals.eta : -1, null);
  const status = debridStatus(row, etaLabel, blockCtx, { nowMs: Date.now() });
  const bar = debridBar(row);
  const pct = Math.round(debridProgress(row) * 100);
  const tint = toneColor(status.tone, colors);
  const all = debridActions(row);
  const stopped = job.phase === 'ask' || job.phase === 'limit' || job.phase === 'sign_in' || job.phase === 'failed';
  const freePlan = debridAccounts.some((a) => a.service === svc && a.connected && a.plan === 'free');
  const errorCopy =
    job.phase === 'failed' || job.phase === 'limit' || job.phase === 'sign_in'
      ? debridErrorCopy(job.error?.code ?? PHASE_CODE[job.phase] ?? '', svc, { freePlan })
      : null;
  // The banner's buttons are the stopped phase's own way out. Remove lives in the menu; Choose files is the list below.
  // A finished one-file job reads like the other pages: Open, then Share | Open folder side by side. Several files:
  // Open folder is the main button.
  const doneOne = job.phase === 'done' && row.children.length === 1 && row.children[0].state === 'finished' && !row.children[0].fileMissing;
  const buttons = all.filter((a) => a.kind !== 'remove' && a.kind !== 'chooseFiles' && a.kind !== 'pause' && a.kind !== 'resume' && !(doneOne && a.kind === 'share'));
  const headerAction = all.find((a) => a.kind === 'pause' || a.kind === 'resume') ?? null;
  const archiveLine = job.phase === 'done' ? debridArchiveLine(job) : null;
  const removeNote = debridRemoveNote(job);
  const childById = new Map<string, DownloadSnapshot>(row.children.map((d) => [d.id, d]));
  const sized = row.children.reduce((n, d) => n + d.downloaded, 0);
  const pickedBytes = job.files.reduce((n, f, i) => (picked.has(i) ? n + (f.size ?? 0) : n), 0);
  const totalBytes = job.files.reduce((n, f) => n + (f.size ?? 0), 0);
  const sizesKnown = job.files.every((f) => f.size != null);

  const headerActions = (
    <>
      {headerAction ? (
        <IconButton icon={headerAction.icon} accessibilityLabel={headerAction.label} onPress={() => void run(headerAction.kind)} />
      ) : null}
      <IconButton icon="more" accessibilityLabel="More options" pressableRef={moreRef} onPress={() => setMoreOpen(true)} />
    </>
  );

  return (
    <Screen onBack={goBack} actions={headerActions} testID="debrid-page">
      {/* The file list is virtualised: a torrent can hold thousands of files. Everything above it is the list's header. */}
      <FlatList
        data={(choosing ? browser.view.rows : job.files) as readonly (FileRow<TreeFile> | DebridJobFile)[]}
        keyExtractor={(x) => (choosing ? (x as FileRow<TreeFile>).key : (x as DebridJobFile).key)}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={20}
        renderItem={({ item, index: i }) => {
          if (!choosing) {
            const f = item as DebridJobFile;
            return (
              <View style={styles.fileGap}>
                <FileLine file={f} child={f.downloadId ? childById.get(f.downloadId) ?? null : null} blockCtx={blockCtx} onOpen={openChild} />
              </View>
            );
          }
          const row = item as FileRow<TreeFile>;
          if (row.kind === 'up') return <UpRow parentName={dirName(row.parent)} onPress={browser.goUp} />;
          if (row.kind === 'folder') {
            const node = row.node;
            const ticked = tickTotals(node.all, picked);
            const { line } = folderLine(node.bytes, ticked, node.all.length, sizesKnown, browser.show ? folderViewCopy.kindNouns[browser.show] : undefined);
            return (
              <FolderRow
                name={node.name}
                line={line}
                state={tickState(node.all, picked)}
                showBox
                onToggle={() => toggleFolder(node.all)}
                onPress={() => browser.enter(node.path)}
                accessibilityLabel={folderSpoken(node.name, node.all.length, ticked.count, undefined, browser.show ? folderViewCopy.kindNouns[browser.show] : undefined)}
                boxLabel={folderViewCopy.tickFolder(node.name)}
                arrivalIndex={fresh ? i : undefined}
              />
            );
          }
          return <AddFileRow file={row.file} label={row.label} checked={picked.has(row.file.index)} onToggle={toggleFile} arrivalIndex={fresh ? i : undefined} />;
        }}
        ListEmptyComponent={<Text style={styles.hint}>{copy.noFiles}</Text>}
        ListFooterComponent={
          choosing && job.files.length > 0 ? (
            <Button
              label={copy.chooseStart(picked.size, formatBytes(pickedBytes))}
              size="lg"
              fullWidth
              loading={busy}
              disabled={picked.size === 0}
              onPress={() => void startChosen()}
            />
          ) : undefined
        }
        ListHeaderComponent={
          <View>
            <View style={styles.nameRow}>
              <LongName name={job.name || 'Torrent'} heading accessibilityLabel={`${job.name}, ${status.text}`} />
              <View style={styles.viaRow}>
                <PixelIcon name="cloud" size={16} color={colors.textMuted} />
                <Text style={styles.via}>{debridRowCopy.via(svc)}</Text>
              </View>
            </View>

            <ProgressCard
              badge={<ProgressBadge label={status.lead} tint={tint} />}
              percent={bar.indeterminate || job.phase === 'ask' || stopped ? '—' : `${pct}%`}
              progress={bar.progress}
              indeterminate={bar.indeterminate}
              tone={bar.tone}
              flow={job.phase === 'downloading' && totals.downBps > 0 ? 'debrid' : null}
              barLabel="Transfer progress"
              accessibilityLabel={`${status.lead}, ${bar.indeterminate ? 'in progress' : `${pct} percent`}`}
            />

            {job.phase === 'ask' ? (
              <View style={styles.block}>
                <Banner tone="info" title={debridRowCopy.ask(svc)} body={copy.askBody(svc)} />
              </View>
            ) : errorCopy ? (
              <View style={styles.block}>
                <Banner tone="danger" title={errorCopy.title} body={errorCopy.body} />
              </View>
            ) : null}
            {job.retryAtMs != null && job.error?.code === 'DEBRID_UNAVAILABLE' && !errorCopy ? (
              <Text style={[styles.hint, styles.block]}>{debridRowCopy.notAnswering(svc, job.retryAtMs, Date.now())}</Text>
            ) : null}
            {archiveLine ? <Text style={[styles.hint, styles.block]}>{archiveLine}</Text> : null}
            {job.stillOnService ? (
              <View style={styles.block}>
                <Banner tone="warning" title={copy.stillOnService(svc)} actionLabel={copy.openService(svc)} onAction={() => void Linking.openURL(DEBRID_SITES[svc]).catch(() => undefined)} />
              </View>
            ) : null}

            {buttons.length > 0 ? (
              <View style={[styles.block, styles.stack]}>
                {buttons.map((a, i) => (
                  <Button key={a.kind} label={a.label} icon={a.icon} variant={i === 0 ? 'primary' : 'secondary'} size={job.phase === 'done' && i === 0 ? 'lg' : undefined} fullWidth disabled={busy} onPress={() => void run(a.kind)} />
                ))}
                {doneOne ? (
                  <ButtonPair keepOrder>
                    <Button label="Share" icon="share" variant="secondary" fullWidth disabled={busy} onPress={() => void run('share')} />
                    <Button label="Open folder" icon="folder" variant="secondary" fullWidth disabled={busy} onPress={() => void run('openFolder')} />
                  </ButtonPair>
                ) : null}
              </View>
            ) : null}

            <SectionHeader title={copy.filesHeading} />
            {choosing && job.files.length > 0 ? (
              <View>
                <Text style={[styles.hint, styles.block]}>{copy.chooseHint}</Text>
                <FilesBar
                  browser={browser}
                  boxState={tickState(browser.view.visible, picked)}
                  onBox={toggleVisible}
                  title={sizesKnown ? folderViewCopy.selectedOf(formatBytes(pickedBytes), formatBytes(totalBytes)) : addTorrentSpaceCopy.selected(picked.size, job.files.length)}
                  subtitle={sizesKnown ? folderViewCopy.filesOf(picked.size, job.files.length) : undefined}
                  canSearch={job.files.length > 1}
                />
              </View>
            ) : null}
          </View>
        }
      />

      <Sheet visible={moreOpen} onClose={() => setMoreOpen(false)} title={job.name || 'Torrent'} returnFocusRef={moreRef}>
        {choosing ? <ListRow title={copy.chooseTitle} icon="file" onPress={() => setMoreOpen(false)} /> : null}
        <ListRow title={copy.copyMagnet} icon="magnet" onPress={() => void copyMagnet()} />
        <ListRow
          title={debridActionLabel('remove', svc)}
          icon="trash"
          destructive
          onPress={() => {
            setMoreOpen(false);
            haptic('warn');
            afterSheetCloses(() => setRemoveOpen(true));
          }}
        />
      </Sheet>
      <DeleteSheet
        visible={removeOpen}
        count={1}
        bytes={sized}
        note={removeNote}
        onClose={() => setRemoveOpen(false)}
        onConfirm={(deleteFiles) => {
          setRemoveOpen(false);
          void actions.remove(row, deleteFiles).then((ok) => {
            if (ok) goBack();
          });
        }}
      />
    </Screen>
  );
}

/** One file of the torrent: what its link download is doing, and a tap to its own page when it has started. */
const FileLine = memo(function FileLine({ file, child, blockCtx, onOpen }: { file: DebridJobFile; child: DownloadSnapshot | null; blockCtx: BlockContext; onOpen: (downloadId: string) => void }) {
  const size = file.size != null ? formatBytes(file.size) : undefined;
  if (!file.chosen) return <ListRow title={file.path} subtitle={[copy.fileSkipped, size].filter(Boolean).join(' · ')} icon="file" disabled />;
  if (!child) return <ListRow title={file.path} subtitle={[copy.fileWaiting, size].filter(Boolean).join(' · ')} icon="file" />;
  const st = downloadStatus(child, undefined, blockCtx);
  return (
    <ListRow
      title={file.path}
      subtitle={[st.lead, size].filter(Boolean).join(' · ')}
      value={`${Math.round(downloadProgress(child) * 100)}%`}
      icon="file"
      onPress={() => onOpen(child.id)}
    />
  );
});

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxxl },
    block: { marginBottom: spacing.md },
    nameRow: { paddingTop: spacing.xs, marginBottom: spacing.md, gap: spacing.xs },
    viaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    via: { ...type.body, fontSize: type.size.md, color: c.textMuted },
    stack: { gap: spacing.sm },
    fileGap: { marginBottom: spacing.sm },
    hint: { ...type.body, fontSize: type.size.md, color: c.textMuted },
  });
