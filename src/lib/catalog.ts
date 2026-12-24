// Feed posts and shop products copied from the original WONTCHANGE site.
export type Post = { id: string; image: string; user: string; caption: string; alt: string };
// Sizes, colors and prices match wontchange.com/store (checked 2026-12-23). Change both together.
export type Product = { id: string; image: string; name: string; priceCents: number; sizes: string[]; color: string; store: string };

export const posts: Post[] = [
  {
    "id": "feed-friends",
    "image": "/__l5e/assets-v1/3b04e60e-986b-450a-aed7-9ff502ae8c6c/feed-friends.jpg",
    "user": "@wontchange",
    "caption": "A place for friends. Clothes for everyone.",
    "alt": "Friends wearing black and white WONTCHANGE tees"
  },
  {
    "id": "feed-uniform",
    "image": "/__l5e/assets-v1/183c374a-93bc-4e6e-a059-bde42c0b990e/feed-uniform.jpg",
    "user": "@community",
    "caption": "Everyday uniform.",
    "alt": "Black WONTCHANGE fit"
  },
  {
    "id": "feed-night",
    "image": "/__l5e/assets-v1/b587c9f7-497a-4a4a-8881-883a5d348770/feed-night.jpg",
    "user": "@community",
    "caption": "We wontchange.",
    "alt": "Night street fit in WONTCHANGE tee"
  },
  {
    "id": "feed-old-internet",
    "image": "/__l5e/assets-v1/f8f6c608-ba13-421d-a5cd-bcea3e5ab649/feed-old-internet.jpg",
    "user": "@community",
    "caption": "Old internet. New clothes.",
    "alt": "Old internet WONTCHANGE fit"
  },
  {
    "id": "feed-palm",
    "image": "/__l5e/assets-v1/bc47f334-5df7-4273-b5f3-c8f18ff1f642/feed-palm.jpg",
    "user": "@community",
    "caption": "Won't change.",
    "alt": "WONTCHANGE written on hand"
  },
  {
    "id": "feed-mail-meme",
    "image": "/__l5e/assets-v1/a96e69bb-0e04-4b7e-a16b-6edc955119ed/feed-mail-meme.jpg",
    "user": "@community",
    "caption": "Me when wontchange comes in the mail.",
    "alt": "WONTCHANGE mail meme"
  }
];

export const products: Product[] = [
  {
    "id": "panty-dropper",
    "image": "/__l5e/assets-v1/bb973e2d-0fbf-4dfa-bad9-6e28d91a153d/prod-panty-dropper.png",
    "name": "Panty Dropper Shirt",
    "priceCents": 1500,
    "sizes": ["M", "L", "XL", "2XL"],
    "color": "Lucent White",
    "store": "https://wontchange.com/store/p/panty-dropper-shirt"
  },
  {
    "id": "zombie-repellent",
    "image": "/__l5e/assets-v1/16f878f9-7d0b-4cfe-8fe7-eb06d71a0168/prod-zombie-repellent.png",
    "name": "Zombie Repellent Tee",
    "priceCents": 1594,
    "sizes": ["S", "M", "L", "XL"],
    "color": "Army Green",
    "store": "https://wontchange.com/store/p/zombie-repellent-tee"
  },
  {
    "id": "spooky-white",
    "image": "/__l5e/assets-v1/3821b4b9-6ef2-4695-b2ed-efd4d49ea171/prod-spooky-white.png",
    "name": "Spooky A Place For Clothes White Tee",
    "priceCents": 1394,
    "sizes": ["M", "L", "XL", "2XL", "3XL"],
    "color": "Lucent White",
    "store": "https://wontchange.com/store/p/spooky-a-place-for-clothes"
  },
  {
    "id": "spooky-black",
    "image": "/__l5e/assets-v1/c6430ad0-6f4e-4c97-ac89-dc5dae4d6c36/prod-spooky-black.png",
    "name": "Spooky A Place For Clothes Black Tee",
    "priceCents": 2400,
    "sizes": ["M", "L", "XL"],
    "color": "Classic Black",
    "store": "https://wontchange.com/store/p/spooky-a-place-for-clothes-black-tee"
  },
  {
    "id": "too-fly",
    "image": "/__l5e/assets-v1/f55c7c8c-13e2-4bde-bd52-524a700ef02f/prod-too-fly.png",
    "name": "Too Fly To Die Tee",
    "priceCents": 3000,
    "sizes": ["M", "L", "XL"],
    "color": "Classic Black",
    "store": "https://wontchange.com/store/p/too-fly-to-die-tee"
  },
  {
    "id": "hang-tee",
    "image": "/__l5e/assets-v1/4889ba61-5679-48a9-932f-4cebf3d97fed/prod-hang-tee.png",
    "name": "Hang Tee",
    "priceCents": 2400,
    "sizes": ["M", "L", "XL"],
    "color": "Lucent White",
    "store": "https://wontchange.com/store/p/hang-tee"
  },
  {
    "id": "have-you-seen",
    "image": "/__l5e/assets-v1/deb6a9de-b871-47a5-acb6-986b97a796f2/prod-have-you-seen.png",
    "name": "Have You Seen Change Before?",
    "priceCents": 2794,
    "sizes": ["S", "M", "L", "XL"],
    "color": "White",
    "store": "https://wontchange.com/store/p/have-you-seen-change-before"
  },
  {
    "id": "notebook",
    "image": "/__l5e/assets-v1/342c7a4a-eff1-4f71-bd19-a97a4711ba34/prod-notebook.png",
    "name": "Notebook",
    "priceCents": 2400,
    "sizes": ["M", "L", "XL", "2XL"],
    "color": "Lucent White",
    "store": "https://wontchange.com/store/p/notebook"
  },
  {
    "id": "coke-tee",
    "image": "/__l5e/assets-v1/f4e279df-e7a2-4ba7-86b6-41a21e8c9fed/prod-coke-tee.png",
    "name": "Coke Tee",
    "priceCents": 1594,
    "sizes": ["S", "M", "L", "XL"],
    "color": "White",
    "store": "https://wontchange.com/store/p/coke-tee"
  },
  {
    "id": "not-a-robot",
    "image": "/__l5e/assets-v1/aacf73fd-11a1-4c0b-a4bb-7b7b1d278498/prod-not-a-robot.png",
    "name": "I'm Not A Robot Tee",
    "priceCents": 2194,
    "sizes": ["S", "M", "L"],
    "color": "Sky Blue",
    "store": "https://wontchange.com/store/p/im-not-a-robot-tee"
  },
  {
    "id": "im-sick",
    "image": "/__l5e/assets-v1/3ad19926-0d3b-4651-a570-6686ce6dc8c0/prod-im-sick.png",
    "name": "I'm Sick Black Tee",
    "priceCents": 3000,
    "sizes": ["M", "L", "XL"],
    "color": "Classic Black",
    "store": "https://wontchange.com/store/p/im-sick-black-tee"
  },
  {
    "id": "normies-gtfo",
    "image": "/__l5e/assets-v1/d362c843-d678-4b1a-a981-55a260318be2/prod-normies-gtfo.png",
    "name": "Normies GTFO Tee",
    "priceCents": 2000,
    "sizes": ["M", "L", "XL"],
    "color": "Flower Gray",
    "store": "https://wontchange.com/store/p/normies-gtfo-tee"
  }
];

export const formatPrice = (cents: number) => `$${(cents / 100).toFixed(2)}`;
