---
title: "Using the optional AI Assistant"
description: "Turn on the optional in-app Assistant in Maglev, connect your own AI provider and API key, and review or confirm any setting changes it suggests."
sidebar:
  order: 29
---

<div class="maglev-tldr">
  <strong>Quick answer:</strong> Turn it on in <strong>Settings → Assistant</strong>, connect your own provider and key, and confirm each action it proposes.
</div>

The Assistant answers questions in plain words and can look things up in Maglev. It suggests changes, but it never makes one on its own. It is experimental and off by default.

## Turn it on

Open **Settings → Assistant** and turn on **Assistant**. This adds the **Assistant** tab. With it off, the tab is gone and nothing is sent anywhere.

The first time you open the tab, **Before you start** explains what gets sent, where your key stays, and that the answers can be wrong. Tap **I understand** to continue, or **Not now** to go back. **Show the usage notice again** brings the notice back.

## Use your own provider

Maglev does not include an AI key. You bring your own from **OpenRouter**, **OpenAI**, **Anthropic (compatible)**, **Groq**, **Gemini (OpenAI-compatible)**, or **Custom (Ollama on your network)** for a server on your own network.

Under **Provider** in Settings:

1. Tap **Sign in with OpenRouter** and paste the code its page shows, or tap **Use another provider or paste a key**.
2. Pick a provider, paste its **API key**, and pick a **Model**. For a custom server, type its **Address** instead, like `http://192.168.1.20:11434/v1`.
3. Tap **Test model**. Maglev keeps the key only after the test passes.

Once set up, the card shows the provider and model with **Change** and **Remove key**. Model chips are marked **Free** or **Paid**, and some providers offer free models. Maglev shows the token count, not the cost.

## What it can do

- Search your sources and compare copies by quality, size and how many people are sharing.
- Look inside a result before you add it, and check its size against your free space.
- Check your downloads and explain why one is stuck.
- Explain words in file names, such as WEB-DL or x265.
- Get an add, pause, file choice or removal ready, or open the screen or setting you need.

## It asks first

Its actions arrive as cards, or as a plan with several steps and one **Confirm**. A card waits until you tap Confirm or dismiss it. Nothing is added, paused or removed without your tap. One message can hold up to two cards, and only one of them can delete something. Read the name, size and source on each card before you confirm.

## What is sent

When you use it, your messages, the torrent names, sizes and search results it looks at, and the names of your downloads go to the provider you picked. Your files never leave the phone. Your API key stays in Android's encrypted storage and is sent only to that provider. A backup never includes it.

## Experimental

The Assistant is experimental, and free models are small. It can misread a question, stop early, pick the wrong result, or write details that are not true. Maglev checks every action before it runs, but check the text too.

## Turn it off

Turn off **Assistant** in Settings, or tap **Remove key** to clear the key. The tab disappears, open cards expire, and nothing more is sent.
