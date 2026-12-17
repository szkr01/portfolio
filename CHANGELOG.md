# CHANGELOG

## 2026-12-17
- Contactページに3Dミニチュア農園トイ「minifarm」を埋め込み。
- WorksにFastAnima、minifarm、tab-fx-rack、computer-mcp、MethodHell、GooseStack、GooseDecompilerを追加。

## 2026-11-05
- Worksの「My Article」にgpu-unlockとGeForceの演算性能制限を扱うZenn記事を追加。
- Worksに「Audio / DSP」カテゴリを設け、VST3エフェクト「Spacify」を追加。
- ページ遷移時のシェーダーコンパイルを非同期化し、事前準備と再利用で再コンパイルを削減。
- シーン読込後に800msの遷移を開始するよう修正し、遅延した遷移要求の反映を防止。
- 遷移時のテクスチャ再利用と重複描画削減を追加。
- テーマ色の補間をCanvasと同じ800msの進捗に同期し、CSSの二重補間と継承文字色の不一致を修正。
