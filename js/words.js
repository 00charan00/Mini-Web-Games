/* =========================================================================
   Impostor Who? — Word Bank
   -------------------------------------------------------------------------
   HOW TO ADD WORDS / CATEGORIES
   - Every entry is a string in the form  "Secret Word|Impostor hint".
     The hint is what an impostor sees when the "impostor hint" option is
     enabled. Keep it vague: related to the word, but not a giveaway.
   - To add a category, copy one of the blocks below, give it a unique key
     (lowercase, no spaces), a display name and an emoji icon, and fill the
     easy / medium / hard lists. It will appear in the setup screen
     automatically — no other file needs to change.
   - "Random Mix" is generated automatically from every category.
   ========================================================================= */
(function (global) {
  'use strict';

  var CATEGORIES = {
    general: {
      name: 'General',
      icon: '💡',
      easy: [
        'Beach|Summer', 'Birthday|Party', 'School|Lessons', 'Rain|Weather',
        'Moon|Night', 'Book|Pages', 'Car|Travel', 'Chair|Furniture',
        'Clock|Time', 'Umbrella|Rainy day', 'Toothbrush|Bathroom', 'Balloon|Air'
      ],
      medium: [
        'Library|Quiet', 'Wedding|Ceremony', 'Camping|Outdoors', 'Hospital|Care',
        'Airport|Departures', 'Volcano|Mountain', 'Museum|Exhibits', 'Lighthouse|Coast',
        'Circus|Show', 'Elevator|Building', 'Treasure|Hidden', 'Passport|Documents'
      ],
      hard: [
        'Nostalgia|Feeling', 'Eclipse|Sky event', 'Labyrinth|Lost', 'Mirage|Illusion',
        'Hourglass|Time', 'Compass|Direction', 'Avalanche|Mountain', 'Origami|Paper',
        'Telescope|Distance', 'Hammock|Relaxing', 'Quicksand|Trap', 'Chandelier|Ceiling'
      ]
    },

    movies: {
      name: 'Movies',
      icon: '🎬',
      easy: [
        'Titanic|Ship', 'Frozen|Sisters', 'Jaws|Ocean', 'Shrek|Swamp',
        'Toy Story|Playroom', 'Star Wars|Galaxy', 'Jurassic Park|Island', 'The Lion King|Savanna',
        'Finding Nemo|Reef', 'Spider-Man|Hero', 'Avatar|Blue', 'Home Alone|Holiday'
      ],
      medium: [
        'Inception|Dreams', 'The Matrix|Simulation', 'Gladiator|Arena', 'Forrest Gump|Running',
        'Ghostbusters|Spirits', 'Back to the Future|Time', 'The Godfather|Family', 'Rocky|Training',
        'Up|Adventure', 'Coco|Music', 'Interstellar|Space', 'Pulp Fiction|Crime'
      ],
      hard: [
        'Parasite|Class', 'Whiplash|Ambition', 'Memento|Memory', 'Amelie|Paris',
        'Casablanca|Classic', 'Vertigo|Heights', 'Arrival|Language', 'Her|Voice',
        'Oldboy|Revenge', 'Fargo|Snow', 'Moonlight|Growing up', 'Psycho|Motel'
      ]
    },

    tvshows: {
      name: 'TV Shows',
      icon: '📺',
      easy: [
        'Friends|Coffee', 'The Simpsons|Yellow', 'SpongeBob|Underwater', 'Stranger Things|Eighties',
        'Game of Thrones|Kingdoms', 'The Office|Paper', 'Breaking Bad|Chemistry', 'Peppa Pig|Muddy',
        'Squid Game|Competition', 'Wednesday|Gothic', 'The Big Bang Theory|Science', 'Sesame Street|Puppets'
      ],
      medium: [
        'Sherlock|Detective', 'The Crown|Royalty', 'Lost|Island', 'Doctor Who|Time travel',
        'The Mandalorian|Bounty', 'Seinfeld|Nothing', 'Money Heist|Robbery', 'Dexter|Secret',
        "Grey's Anatomy|Surgery", 'Black Mirror|Technology', 'Brooklyn Nine-Nine|Precinct', 'The Witcher|Monsters'
      ],
      hard: [
        'Twin Peaks|Mystery', 'The Wire|City', 'Succession|Inheritance', 'Fleabag|Monologue',
        'Severance|Work life', 'Mad Men|Advertising', 'Dark|Time loop', 'Arrested Development|Family',
        'The Sopranos|Therapy', 'Chernobyl|Disaster', 'Lupin|Thief', 'Westworld|Robots'
      ]
    },

    food: {
      name: 'Food',
      icon: '🍕',
      easy: [
        'Pizza|Slices', 'Burger|Bun', 'Ice Cream|Cold', 'Banana|Yellow',
        'Pancake|Breakfast', 'Chocolate|Sweet', 'Popcorn|Movies', 'Apple|Fruit',
        'Sandwich|Lunch', 'Cheese|Dairy', 'Egg|Breakfast', 'Spaghetti|Italian'
      ],
      medium: [
        'Sushi|Japanese', 'Taco|Shell', 'Croissant|Bakery', 'Lasagna|Layers',
        'Avocado|Green', 'Burrito|Wrapped', 'Waffle|Grid', 'Dumpling|Steamed',
        'Pretzel|Twisted', 'Curry|Spicy', 'Donut|Hole', 'Omelette|Eggs'
      ],
      hard: [
        'Risotto|Rice', 'Tiramisu|Dessert', 'Paella|Pan', 'Kimchi|Fermented',
        'Falafel|Fried', 'Hummus|Dip', 'Ratatouille|Vegetables', 'Baklava|Layers',
        'Gnocchi|Potato', 'Ceviche|Citrus', 'Truffle|Rare', 'Wasabi|Hot'
      ]
    },

    animals: {
      name: 'Animals',
      icon: '🦁',
      easy: [
        'Dog|Pet', 'Cat|Pet', 'Elephant|Big', 'Lion|Mane',
        'Giraffe|Tall', 'Penguin|Cold', 'Monkey|Bananas', 'Rabbit|Hop',
        'Horse|Ride', 'Cow|Farm', 'Fish|Water', 'Bear|Forest'
      ],
      medium: [
        'Kangaroo|Pouch', 'Dolphin|Smart', 'Octopus|Ocean', 'Owl|Night',
        'Zebra|Savanna', 'Flamingo|Pink', 'Koala|Tree', 'Panda|Bamboo',
        'Crocodile|River', 'Peacock|Feathers', 'Hedgehog|Spiky', 'Shark|Fin'
      ],
      hard: [
        'Platypus|Odd', 'Chameleon|Color', 'Axolotl|Aquatic', 'Narwhal|Arctic',
        'Pangolin|Scales', 'Sloth|Slow', 'Armadillo|Armor', 'Mantis|Insect',
        'Okapi|Rare', 'Capybara|Rodent', 'Jellyfish|Sting', 'Albatross|Wings'
      ]
    },

    countries: {
      name: 'Countries',
      icon: '🌍',
      easy: [
        'France|Europe', 'Japan|Asia', 'Brazil|South America', 'Italy|Europe',
        'Mexico|North America', 'Egypt|Africa', 'Canada|North America', 'China|Asia',
        'India|Asia', 'Australia|Oceania', 'United States|North America', 'Spain|Europe'
      ],
      medium: [
        'Greece|Europe', 'Argentina|South America', 'Thailand|Asia', 'Norway|Europe',
        'Kenya|Africa', 'Turkey|Eurasia', 'Ireland|Europe', 'Peru|South America',
        'South Korea|Asia', 'Switzerland|Europe', 'Netherlands|Europe', 'New Zealand|Oceania'
      ],
      hard: [
        'Iceland|Europe', 'Mongolia|Asia', 'Madagascar|Africa', 'Bhutan|Asia',
        'Croatia|Europe', 'Morocco|Africa', 'Chile|South America', 'Vietnam|Asia',
        'Finland|Europe', 'Jamaica|Caribbean', 'Nepal|Asia', 'Fiji|Oceania'
      ]
    },

    technology: {
      name: 'Technology',
      icon: '💻',
      easy: [
        'Computer|Machine', 'Smartphone|Pocket', 'Internet|Online', 'Keyboard|Typing',
        'Robot|Machine', 'Television|Screen', 'Camera|Photos', 'Headphones|Music',
        'Email|Message', 'Video Game|Play', 'Printer|Paper', 'Battery|Power'
      ],
      medium: [
        'Wi-Fi|Wireless', 'Bluetooth|Pairing', 'Drone|Flying', 'Smartwatch|Wrist',
        'Password|Secret', 'Satellite|Orbit', 'Hard Drive|Storage', 'Emoji|Expression',
        'Selfie|Photo', 'Bitcoin|Currency', 'Virtual Reality|Headset', 'GPS|Navigation'
      ],
      hard: [
        'Algorithm|Steps', 'Blockchain|Ledger', 'Firewall|Protection', 'Cloud Computing|Servers',
        'Encryption|Secret', 'Semiconductor|Chips', 'Quantum Computer|Physics', 'Hologram|Light',
        'Microchip|Tiny', '3D Printer|Layers', 'Machine Learning|Data', 'Cybersecurity|Defense'
      ]
    },

    sports: {
      name: 'Sports',
      icon: '⚽',
      easy: [
        'Soccer|Goal', 'Basketball|Court', 'Tennis|Racket', 'Swimming|Pool',
        'Baseball|Bat', 'Golf|Club', 'Boxing|Gloves', 'Running|Track',
        'Volleyball|Net', 'Cycling|Wheels', 'Skiing|Snow', 'Karate|Belt'
      ],
      medium: [
        'Surfing|Waves', 'Hockey|Ice', 'Cricket|Bat', 'Rugby|Tackle',
        'Gymnastics|Flexible', 'Archery|Target', 'Badminton|Shuttle', 'Bowling|Pins',
        'Skateboarding|Tricks', 'Wrestling|Mat', 'Marathon|Distance', 'Table Tennis|Paddle'
      ],
      hard: [
        'Fencing|Sword', 'Curling|Stones', 'Polo|Horses', 'Lacrosse|Stick',
        'Triathlon|Three', 'Water Polo|Pool', 'Pole Vault|Height', 'Decathlon|Ten',
        'Sumo|Japan', 'Bobsled|Ice', 'Javelin|Throw', 'Parkour|City'
      ]
    },

    harrypotter: {
      name: 'Harry Potter',
      icon: '🪄',
      easy: [
        'Hogwarts|School', 'Wand|Magic', 'Quidditch|Sport', 'Owl|Mail',
        'Broomstick|Flying', 'Dragon|Fire', 'Dumbledore|Headmaster', 'Hagrid|Giant',
        'Spell|Magic', 'Hermione|Clever', 'Voldemort|Villain', 'Invisibility Cloak|Hidden'
      ],
      medium: [
        'Gryffindor|House', 'Slytherin|House', 'Patronus|Protection', 'Horcrux|Soul',
        'Dementor|Dark', 'Diagon Alley|Shopping', 'Hedwig|Pet', 'Sorting Hat|Choice',
        'Hogwarts Express|Train', 'Golden Snitch|Game', 'Butterbeer|Drink', 'Snape|Potions'
      ],
      hard: [
        'Pensieve|Memory', 'Basilisk|Serpent', 'Animagus|Transform', 'Polyjuice Potion|Disguise',
        "Marauder's Map|Secret", 'Room of Requirement|Hidden', 'Mandrake|Plant', 'Thestral|Creature',
        'Ravenclaw|House', 'Deathly Hallows|Legend', 'Azkaban|Prison', 'Hufflepuff|House'
      ]
    }
  };

  var RANDOM_MIX = { id: 'random', name: 'Random Mix', icon: '🎲' };
  var DIFFICULTIES = ['easy', 'medium', 'hard'];

  function parseEntry(entry, categoryId) {
    var parts = String(entry).split('|');
    return {
      text: parts[0].trim(),
      hint: (parts[1] || '').trim(),
      categoryId: categoryId,
      categoryName: CATEGORIES[categoryId].name
    };
  }

  /** Category list for the setup screen (Random Mix last). */
  function list() {
    var out = Object.keys(CATEGORIES).map(function (id) {
      return { id: id, name: CATEGORIES[id].name, icon: CATEGORIES[id].icon };
    });
    out.push({ id: RANDOM_MIX.id, name: RANDOM_MIX.name, icon: RANDOM_MIX.icon });
    return out;
  }

  /** All words for a category + difficulty, as parsed objects. */
  function pool(categoryId, difficulty) {
    var diff = DIFFICULTIES.indexOf(difficulty) >= 0 ? difficulty : 'easy';
    var ids = categoryId === RANDOM_MIX.id || !CATEGORIES[categoryId]
      ? Object.keys(CATEGORIES)
      : [categoryId];
    var words = [];
    ids.forEach(function (id) {
      (CATEGORIES[id][diff] || []).forEach(function (entry) {
        words.push(parseEntry(entry, id));
      });
    });
    return words;
  }

  function categoryName(id) {
    if (id === RANDOM_MIX.id) return RANDOM_MIX.name;
    return CATEGORIES[id] ? CATEGORIES[id].name : 'Unknown';
  }

  function categoryIcon(id) {
    if (id === RANDOM_MIX.id) return RANDOM_MIX.icon;
    return CATEGORIES[id] ? CATEGORIES[id].icon : '❔';
  }

  function isValidCategory(id) {
    return id === RANDOM_MIX.id || Object.prototype.hasOwnProperty.call(CATEGORIES, id);
  }

  global.WordBank = {
    CATEGORIES: CATEGORIES,
    RANDOM_ID: RANDOM_MIX.id,
    DIFFICULTIES: DIFFICULTIES,
    list: list,
    pool: pool,
    categoryName: categoryName,
    categoryIcon: categoryIcon,
    isValidCategory: isValidCategory
  };
})(typeof window !== 'undefined' ? window : globalThis);
