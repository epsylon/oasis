# Oasis AI General Info

The Collective Artificial Intelligence (CAI) of Oasis is called **"42"**.

## Model

`src/AI/oasis-42-1-chat.Q4_K_M.gguf` is **Qwen2.5-3B-Instruct** quantised to Q4_K_M, released under the Apache-2.0 licence.

It is multilingual, has a long context window and runs on the CPU of an ordinary machine. Oasis sizes the context it uses to the memory of the machine. No GPU is required or used.

## How 42 answers

1. **Questions about you and your network** (balance and ECO value, UBI, karma, agenda, events, tasks, transfers, who follows you, inbox, government, emergencies, jobs, market, shops, school, projects, housing, industry, campaigns, logistics, calendars, votes, wiki, chats, mailing lists, podcasts, media, blogs, reports, games, tags, favorites, modules, network status) are answered from the **live data of your node**. 42 answers with short sentences that Oasis has in your language, filled with those facts: the model does not rewrite them, so they work without it. When the bar at the top would take your question to a page, the answer keeps to the facts of that module and its link goes to that page. The answer ends with the links to the places the facts come from. A question is matched by whole words, never by letters inside another word.
2. **Questions about Oasis itself** (what a module is for, how the parliament, the courts, the industry, the UBI, the L.A.R.P. or the branches of code work) are answered from **what Oasis says about itself**: what Oasis says it is, the description of every enabled module and the rules each module shows on its rules page, in your language. 42 answers with those texts as they are, with or without the model. The answer ends with the link to the place. An approved exchange that is almost identical to your question comes first. When a question is about your data and about Oasis at once (*what is a tribe?*), 42 gives both: the rules that answer what you ask come first, then your data; when no rule answers it, your data comes first and the description of the module after it.
3. **Other questions**, and anything you ask 42 to write (a letter, a poem, a translation), are answered by the model with the help of the **knowledge of the network**. When the model is loaded, it is the model that tells a request to write from a question. For the rest: the exchanges approved by you or by inhabitants you follow are embedded and the ones closest to your question (weighted by how many of those inhabitants approve each one) are handed to the model as context. If an approved exchange is almost identical to your question, its answer is returned directly.
4. The conversation keeps the last turns as history and answers in your Oasis language.

## Collective training

An answer written by the model is voted like a reply in the forums, with ▲ and ▼. Voting ▲ publishes the exchange to the network as an `aiExchange` message; voting ▼ keeps it out. When 42 gives you an answer that others approved, it shows how many inhabitants you follow voted it ▲ and ▼ and lets you add your vote. An answer is worth the number of distinct inhabitants you follow who approve it, minus the ones who marked it as not useful; the rating its author gave it does not count, and an answer with no net approval is not used. That is the knowledge 42 reads from.

Answers built from the data of your node cannot be approved, so they are never published.

**Settings › AI › Export Fine-Tuning** downloads every approved exchange of the network (except the ones voted unhelpful) as a JSONL file in chat format, ready for an offline fine-tuning run.

## Mentioning 42

Writing `@42` in any text you publish (a post, a comment, a chat message) asks 42 the rest of that text. The assistant is the same on every node: its name, its identifier and its picture are part of Oasis, and no inhabitant can take that name.

- If the answer uses the data of your node, it is always private: nothing is published and no choice is offered.
- Otherwise 42 asks where you want the answer. **Private** (the default) publishes nothing: you return to the place where you were writing, and your question stays there with the answer right below it, in the thread where you asked, marked as shown only to you, until you remove it with ✕. **Public** publishes your message with the answer of 42 below it, inside the same message and signed by you. If the message cannot be published with the answer (in a feed, for instance, when both together are over 280 characters), nothing is published: 42 answers you in private and says why, and what you wrote stays in the form.

A mention of `@42` is a link to the public answers 42 has given, listed by Search.

42 only answers; it does not act on your behalf.

## AINav

The bar at the top compares what you write with the name and description of every module in your language, and with the descriptions of its pages. It jumps only when one place clearly wins; otherwise it offers up to three. The option you pick for a phrase is remembered on your device, and the same phrase jumps there the next time.

## Service

The model runs in a separate process on `127.0.0.1:4001`, started by Oasis with a per-session token and stopped with it. It is never reachable from the LAN. Without the model file nothing is started: 42 still answers from the data of your node and from what Oasis says about itself, and when a question needs the model it says that it needs more training for it. Settings › AI then only shows what does not depend on the model.

## What stays on your device

Your conversation (`oasis/ai/AI-history.json`, in the folder of each account), the private answers to your mentions of 42, what the AINav bar learned from your choices and the embedding caches. Only what you explicitly approve, and the public answers you ask for, are published.
