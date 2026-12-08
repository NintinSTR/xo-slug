import { DialogueSpeaker } from './types';

export interface DialogueEntry {
  speaker: DialogueSpeaker;
  speakerName: string;
  text: string;
}

export interface LevelDialogueScript {
  briefing: DialogueEntry;
  bossIntro: DialogueEntry;
  phase2: DialogueEntry;
  phase3: DialogueEntry;
  defeat: DialogueEntry;
  deekReply: DialogueEntry;
}

export const LEVEL_DIALOGUES: Record<number, LevelDialogueScript> = {
  1: {
    briefing: {
      speaker: 'COMMAND',
      speakerName: 'COMMAND',
      text: "Deek, the FUD army took Market Street. Clear it and find who's spreading the panic.",
    },
    bossIntro: {
      speaker: 'FUD_CRAB',
      speakerName: 'FUD CRAB',
      text: 'Everything is going to zero, little chicken!',
    },
    phase2: {
      speaker: 'FUD_CRAB',
      speakerName: 'FUD CRAB',
      text: 'Sell! Sell! SELL!',
    },
    phase3: {
      speaker: 'FUD_CRAB',
      speakerName: 'FUD CRAB',
      text: 'My claws never close a position!',
    },
    defeat: {
      speaker: 'FUD_CRAB',
      speakerName: 'FUD CRAB',
      text: 'It was... just a dip...',
    },
    deekReply: {
      speaker: 'DEEK',
      speakerName: 'DEEK',
      text: "Fear is cheap. I'm not selling.",
    },
  },
  2: {
    briefing: {
      speaker: 'COMMAND',
      speakerName: 'COMMAND',
      text: 'Something huge is liquidating everyone at the docks. Watch the water.',
    },
    bossIntro: {
      speaker: 'LIQUIDATOR_WHALE',
      speakerName: 'LIQUIDATOR WHALE',
      text: 'I smell high leverage. Dinner time.',
    },
    phase2: {
      speaker: 'CAPTAIN_BEAR',
      speakerName: 'CAPTAIN BEAR',
      text: 'Fire everything! Margin call!',
    },
    phase3: {
      speaker: 'LIQUIDATOR_WHALE',
      speakerName: 'LIQUIDATOR WHALE',
      text: "Your stop loss can't save you down here!",
    },
    defeat: {
      speaker: 'LIQUIDATOR_WHALE',
      speakerName: 'LIQUIDATOR WHALE',
      text: 'Glub... I got... liquidated...',
    },
    deekReply: {
      speaker: 'DEEK',
      speakerName: 'DEEK',
      text: "Should've used isolated margin.",
    },
  },
  3: {
    briefing: {
      speaker: 'COMMAND',
      speakerName: 'COMMAND',
      text: 'The Gas Guzzler is charging tolls on every trade in the canyon. Stop that train.',
    },
    bossIntro: {
      speaker: 'GAS_GUZZLER',
      speakerName: 'GAS GUZZLER',
      text: "All aboard! That'll be 500 gwei per ride!",
    },
    phase2: {
      speaker: 'GAS_GUZZLER',
      speakerName: 'GAS GUZZLER',
      text: 'Fees are going UP!',
    },
    phase3: {
      speaker: 'GAS_GUZZLER',
      speakerName: 'GAS GUZZLER',
      text: 'Full speed! Burn it all!',
    },
    defeat: {
      speaker: 'GAS_GUZZLER',
      speakerName: 'GAS GUZZLER',
      text: 'Out of... gas...',
    },
    deekReply: {
      speaker: 'DEEK',
      speakerName: 'DEEK',
      text: 'Transaction failed. For you.',
    },
  },
  4: {
    briefing: {
      speaker: 'COMMAND',
      speakerName: 'COMMAND',
      text: 'The cold wallet vault is under attack. Protect the keys, Deek.',
    },
    bossIntro: {
      speaker: 'ICE_BEAR',
      speakerName: 'ICE BEAR COLOSSUS',
      text: 'Your coins are frozen. Forever.',
    },
    phase2: {
      speaker: 'ICE_BEAR',
      speakerName: 'ICE BEAR COLOSSUS',
      text: 'Feel the bear market chill!',
    },
    phase3: {
      speaker: 'ICE_BEAR',
      speakerName: 'ICE BEAR COLOSSUS',
      text: 'The vault is MINE!',
    },
    defeat: {
      speaker: 'ICE_BEAR',
      speakerName: 'ICE BEAR COLOSSUS',
      text: 'Core... melting...',
    },
    deekReply: {
      speaker: 'DEEK',
      speakerName: 'DEEK',
      text: 'Not your keys, not your vault.',
    },
  },
  5: {
    briefing: {
      speaker: 'COMMAND',
      speakerName: 'COMMAND',
      text: 'A 100x zeppelin is over the fleet. High risk, high altitude. Take it down.',
    },
    bossIntro: {
      speaker: 'ZEPPELIN',
      speakerName: '100X ZEPPELIN',
      text: 'Why trade 1x when you can fly 100x?',
    },
    phase2: {
      speaker: 'ZEPPELIN',
      speakerName: '100X ZEPPELIN',
      text: 'Send the fighters! Max leverage!',
    },
    phase3: {
      speaker: 'ZEPPELIN',
      speakerName: '100X ZEPPELIN',
      text: "We're losing altitude! Add more margin!",
    },
    defeat: {
      speaker: 'ZEPPELIN',
      speakerName: '100X ZEPPELIN',
      text: 'Position... closed...',
    },
    deekReply: {
      speaker: 'DEEK',
      speakerName: 'DEEK',
      text: 'What goes up 100x comes down faster.',
    },
  },
  6: {
    briefing: {
      speaker: 'COMMAND',
      speakerName: 'COMMAND',
      text: 'This is it. The Rug Lord is inside. End this, Deek.',
    },
    bossIntro: {
      speaker: 'RUG_LORD',
      speakerName: 'RUG LORD',
      text: 'Welcome, little chicken. Mind the floor.',
    },
    phase2: {
      speaker: 'RUG_LORD',
      speakerName: 'RUG LORD',
      text: 'You think you can stop the rug?',
    },
    phase3: {
      speaker: 'RUG_LORD',
      speakerName: 'RUG LORD',
      text: 'Pull it! PULL EVERYTHING!',
    },
    defeat: {
      speaker: 'RUG_LORD',
      speakerName: 'RUG LORD',
      text: 'No... not my exit liquidity...',
    },
    deekReply: {
      speaker: 'DEEK',
      speakerName: 'DEEK',
      text: "Rug pulled. Market's open again.",
    },
  },
};

export const VICTORY_CREDITS = [
  'XO SLUG: RUG PULL RUMBLE',
  'STARRING DEEK THE XO MARKET ROOSTER',
  '---',
  'BEAR ARMY COMMAND DEFEATED:',
  'THE FUD CRAB · MARKET STREET',
  'THE LIQUIDATOR WHALE · LIQUIDATION DOCKS',
  'THE GAS GUZZLER · GAS FEE CANYON',
  'THE ICE BEAR COLOSSUS · COLD WALLET TUNDRA',
  'THE 100X ZEPPELIN · LEVERAGE SKIES',
  'THE RUG LORD · THE BEAR FORTRESS',
  '---',
  'ALL HOSTAGE CHICKS SAFE AND SOUND',
  'LIQUIDITY RESTORED ACROSS ALL SECTORS',
  'THANK YOU FOR PLAYING!',
];
