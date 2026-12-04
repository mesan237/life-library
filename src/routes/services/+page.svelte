<script lang="ts">
  import { resolve } from "$app/paths";
</script>

<svelte:head>
  <title>Services we use · Life Library</title>
</svelte:head>

<main>
  <h1>Services we use</h1>
  <p>
    These companies and organisations process data for Life Library. None of them may train AI
    models on your content.
  </p>

  <dl>
    <dt>Anthropic (United States)</dt>
    <dd>
      AI processing. Receives the text of your Discoveries to extract Claims, suggest a Category and
      Tags, write Summaries and assess research. Not used when you turn AI off.
    </dd>

    <dt>OpenAlex, Europe PMC and PubMed</dt>
    <dd>
      Research databases. Receive search queries written from your Claims, never your Notes or your
      account details. Not used when you turn AI off.
    </dd>

    <dt>Fly.io (servers in Toronto, Canada)</dt>
    <dd>Hosts the app and its database, where your library is stored.</dd>

    <dt>Resend</dt>
    <dd>Sends account emails, such as password resets. Receives your email address.</dd>

    <dt>Google</dt>
    <dd>Only if you choose to sign in with Google. Confirms your identity and email address.</dd>
  </dl>

  <p>
    Life Library is not medical advice. Verdicts summarise research found automatically and can be
    wrong or out of date.
  </p>
  <p><a href={resolve("/")}>Back to Life Library</a></p>
</main>

<style>
  main {
    max-width: 40rem;
    margin: 0 auto;
    padding: 2rem 1rem 4rem;
  }
  dt {
    font-weight: 700;
    margin-top: 1rem;
  }
  dd {
    margin: 0.25rem 0 0;
  }
</style>
