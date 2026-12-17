<script setup lang="ts">
import ArticleCard from "../../components/article/ArticleCard.vue";
import ArticleCardGrid from "../../components/article/ArticleCardGrid.vue";
import ArticleHeading from "../../components/article/ArticleHeading.vue";
import ArticleNumberList from "../../components/article/ArticleNumberList.vue";
import ArticleQuote from "../../components/article/ArticleQuote.vue";
import ArticleTagList from "../../components/article/ArticleTagList.vue";
import ArticleText from "../../components/article/ArticleText.vue";
import InlineAccent from "../../components/article/InlineAccent.vue";
import InlineCode from "../../components/article/InlineCode.vue";
import Live2DCharacter from "../../components/article/Live2DCharacter.vue";

const interestedItems = [
  "Machine Learning",
  "Rendering",
  "Reverse Engineering",
  "Agent Loop Optimization",
  "Design",
  "Music",
];

const technicalSkillsItems = [
  "Python",
  "JavaScript",
  "TypeScript",
  "React",
  "Vue.js",
  "Node.js",
  "C/C++",
  "C#",
  "Java",
  "Rust",
  "x86-64 Assembly",
  "PowerPC Assembly",
  "GLSL",
];

const toolsItems = [
  "Visual Studio Code",
  "Zed",
  "Antigravity",
  "WSL",
  "Git",
  "Ghidra/IDA Pro",
  "Codex",
  "Opencode",
  "DeepSeek Harness",
  "Ableton Live",
  "Procreate",
  "Blender"
];

</script>

<template>
  <article>
    <header class="mb-12">
      <div class="my-8">
        <Live2DCharacter :boil-intensity="1.5" />
      </div>
      <ArticleHeading :level="1">
        About: 
        <span class="theme-accent color-transition">szkr01</span>
      </ArticleHeading>

      <p class="theme-muted color-transition text-lg leading-relaxed">
        プログラミング、機械学習、絵、音楽<br />
        普段は、Web アプリや、検索システムなどを作っています。抽象的なものが好きです。普遍的に表層だけでなく、内部の仕組みや実装そのものにも興味があり、リバースエンジニアリングを趣味で行います。メイン言語はJavaScriptです。
      </p>
    </header>

    <section class="mb-10">
      <ArticleHeading :level="2" accent bordered>Interested In</ArticleHeading>
      <ArticleText class="mb-4">
        関心のある分野
      </ArticleText>
      <ArticleTagList :items="interestedItems" />
    </section>

    <section class="mb-10">
      <ArticleHeading :level="2" accent bordered>Technical Skills</ArticleHeading>
      <ArticleText class="mb-4">
        経験のある技術スタック
      </ArticleText>
      <ArticleTagList :items="technicalSkillsItems" />
    </section>

    <section class="mb-10">
      <ArticleHeading :level="2" accent bordered>Tools</ArticleHeading>
      <ArticleText class="mb-4">
        普段使っているツールや環境
      </ArticleText>
      <ArticleTagList :items="toolsItems" />
    </section>

    <section class="mb-10">
      <ArticleHeading :level="2" accent bordered>Recent Works</ArticleHeading>
      <ArticleText class="mb-4">
        公開されている主な過去作品
      </ArticleText>
      <ul class="list-disc pl-6 space-y-2 theme-text color-transition leading-relaxed">
        <li><strong><a href="https://github.com/szkr01/portfolio/" rel="noopener noreferrer" class="theme-accent hover:underline">portfolio</a></strong> - このページ自体</li>
        <li><strong><a href="https://github.com/szkr01/FrameMesh" target="_blank" rel="noopener noreferrer" class="theme-accent hover:underline">FrameMesh</a></strong> - 回転動画や複数視点の画像から3D三角形メッシュを作成・OBJ / GLB書き出しできるブラウザエディタ</li>
        <li><strong><a href="https://github.com/szkr01/FastAnima" target="_blank" rel="noopener noreferrer" class="theme-accent hover:underline">FastAnima</a></strong> - Animaに特化したC++ / CUDA製の画像生成推論サーバー</li>
        <li><strong><a href="https://github.com/szkr01/MethodHell" target="_blank" rel="noopener noreferrer" class="theme-accent hover:underline">MethodHell</a></strong> - メソッドチェーンとラムダ式だけで記述する、GCなし・静的型付けの式指向プログラミング言語</li>
        <li><strong><a href="https://github.com/szkr01/minifarm" target="_blank" rel="noopener noreferrer" class="theme-accent hover:underline">minifarm</a></strong> - Webページに埋め込めるMinecraft風の3Dミニチュア農園トイ（Contactページの左シーン）</li>
        <li><strong><a href="https://github.com/szkr01/GooseStack" target="_blank" rel="noopener noreferrer" class="theme-accent hover:underline">GooseStack</a></strong> - Ghidra 12.1.4のStack解析器を並列Gooseエンジンで置換するネイティブ拡張</li>
        <li><strong><a href="https://github.com/szkr01/computer-mcp" target="_blank" rel="noopener noreferrer" class="theme-accent hover:underline">computer-mcp</a></strong> - Windowsタスクトレイに常駐し、Tailscale Funnel経由で接続するRust製MCPサーバー</li>
        <li><strong><a href="https://github.com/szkr01/tab-fx-rack" target="_blank" rel="noopener noreferrer" class="theme-accent hover:underline">tab-fx-rack</a></strong> - YouTube / SoundCloudのタブ音声をリアルタイム加工するChrome拡張</li>
      </ul>
    </section>
  </article>
</template>
