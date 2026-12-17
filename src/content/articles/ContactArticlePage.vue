<script setup lang="ts">
import ArticleHeading from "../../components/article/ArticleHeading.vue";
import ArticleLink from "../../components/article/ArticleLink.vue";
import ArticleText from "../../components/article/ArticleText.vue";
</script>

<template>
  <article>
    <header class="mb-12">
      <ArticleHeading :level="1">
        <span class="theme-accent color-transition">Contact</span>
      </ArticleHeading>
    </header>

    <section>
      <ArticleText class="mb-4">
        ご質問やお仕事のご依頼などがある場合は、GitHubからご連絡いただけると幸いです。
      </ArticleText>
      <ArticleText>
        <ArticleLink href="https://github.com/szkr01/">GitHub - szkr01</ArticleLink>
      </ArticleText>
    </section>

    <section class="mt-10">
      <div class="w-full max-w-[360px] aspect-square overflow-hidden rounded-2xl border border-current/15">
        <iframe
          src="https://szkr01.github.io/minifarm/"
          title="minifarm"
          class="h-full w-full border-0"
          loading="lazy"
        />
      </div>
    </section>
  </article>
</template>
