# CHANGELOG

## 2026-12-17
- Works（Runtime / Reverse Engineering）に「KUE-CHIP2-TOOLKIT」を追加。
- Contactページのテーマをダークに変更し、色抽出を安定したOklab平均ベース（`themeStrategy: "average"`）に切り替えて虹色フリッカーを解消。
- AboutページのInterested Inに「Agent Loop Optimization」、Toolsに「Zed」「DeepSeek Harness」を追加。
- Works（Graphics / Interactive）およびAboutページのRecent Worksに「FrameMesh」を追加。
- AboutページのRecent Worksを最新作品（FastAnima、MethodHell、minifarm、GooseStack、computer-mcp、tab-fx-rack）に更新。
- Contactページの左Canvasシーンを「minifarm」の直接統合（動的ESモジュール読込・単一rAF駆動・定常時2Dコピーなし・800ms live-mix遷移対応・離脱時破棄）に変更。
- WorksにFastAnima、minifarm、tab-fx-rack、computer-mcp、MethodHell、GooseStack、GooseDecompilerを追加。

## 2026-11-05
- Worksの「My Article」にgpu-unlockとGeForceの演算性能制限を扱うZenn記事を追加。
- Worksに「Audio / DSP」カテゴリを設け、VST3エフェクト「Spacify」を追加。
- ページ遷移時のシェーダーコンパイルを非同期化し、事前準備と再利用で再コンパイルを削減。
- シーン読込後に800msの遷移を開始するよう修正し、遅延した遷移要求の反映を防止。
- 遷移時のテクスチャ再利用と重複描画削減を追加。
- テーマ色の補間をCanvasと同じ800msの進捗に同期し、CSSの二重補間と継承文字色の不一致を修正。
