# Groanyard sound list

Placeholder sounds ship as **OGG Vorbis 44.1 kHz** (preferred) plus an **MP3** fallback for older iOS. Mono for SFX, stereo for music. Drop your own recording in `public/assets/sounds/` using the same file name (both `.ogg` and `.mp3` if you can) — no code change needed.

Every event has its own unique sample. Nothing is reused across different events.

| Sound ID | File name (no extension) | When it plays | Suggested length | Channels |
| --- | --- | --- | --- | --- |
| `ui_click` | `ui_click` | Menu and editor buttons | ~80 ms | mono |
| `ui_deny` | `ui_deny` | Invalid buy or blocked action | ~180 ms | mono |
| `ui_pause` | `ui_pause` | Pause menu opens | ~150 ms | mono |
| `ui_back` | `ui_back` | Leaving a menu or returning to the editor | ~120 ms | mono |
| `sfx_round_start` | `sfx_round_start` | A regular round begins | ~1.1 s | mono |
| `sfx_round_end` | `sfx_round_end` | The last zombie of a regular round dies | ~800 ms | mono |
| `sfx_dog_round_start` | `sfx_dog_round_start` | A dog / hellhound round begins | ~1.4 s | mono |
| `sfx_dog_round_end` | `sfx_dog_round_end` | The last dog of a dog round dies (before Max Ammo) | ~900 ms | mono |
| `sfx_game_over` | `sfx_game_over` | All players are down and the game ends | ~1.6 s | mono |
| `sfx_player_hurt` | `sfx_player_hurt` | The player takes damage | ~200 ms | mono |
| `sfx_player_down` | `sfx_player_down` | The player is downed | ~600 ms | mono |
| `sfx_player_revive` | `sfx_player_revive` | A downed player is revived | ~500 ms | mono |
| `sfx_player_knife` | `sfx_player_knife` | Melee / knife hit | ~160 ms | mono |
| `sfx_zombie_hit` | `sfx_zombie_hit` | A bullet hits a zombie body | ~80 ms | mono |
| `sfx_zombie_hit_head` | `sfx_zombie_hit_head` | A bullet hits a zombie head | ~100 ms | mono |
| `sfx_zombie_kill` | `sfx_zombie_kill` | A zombie dies (body shot / knife) | ~220 ms | mono |
| `sfx_zombie_kill_head` | `sfx_zombie_kill_head` | A zombie dies to a headshot | ~260 ms | mono |
| `sfx_bullet_impact_wall` | `sfx_bullet_impact_wall` | A bullet hits a wall or solid prop | ~100 ms | mono |
| `sfx_explode` | `sfx_explode` | An explosive weapon detonates | ~450 ms | mono |
| `sfx_explode_big` | `sfx_explode_big` | A Big Boom (nuke) power-up detonates | ~700 ms | mono |
| `sfx_zombie_groan_1` | `sfx_zombie_groan_1` | A walker or brute groan (variant 1) | ~750 ms | mono |
| `sfx_zombie_groan_2` | `sfx_zombie_groan_2` | A walker or brute groan (variant 2) | ~800 ms | mono |
| `sfx_zombie_groan_3` | `sfx_zombie_groan_3` | A walker or brute groan (variant 3) | ~850 ms | mono |
| `sfx_zombie_groan_4` | `sfx_zombie_groan_4` | A walker or brute groan (variant 4) | ~900 ms | mono |
| `sfx_zombie_tear` | `sfx_zombie_tear` | A zombie tears a window board | ~200 ms | mono |
| `sfx_zombie_attack` | `sfx_zombie_attack` | A zombie swipe hits or winds up | ~220 ms | mono |
| `sfx_zombie_enter` | `sfx_zombie_enter` | A zombie climbs in through a window | ~300 ms | mono |
| `sfx_dog_bark_1` | `sfx_dog_bark_1` | A dog barks (variant 1) | ~320 ms | mono |
| `sfx_dog_bark_2` | `sfx_dog_bark_2` | A dog barks (variant 2) | ~380 ms | mono |
| `sfx_dog_attack` | `sfx_dog_attack` | A dog leap / bite | ~240 ms | mono |
| `sfx_window_board` | `sfx_window_board` | The player nails a board onto a window | ~120 ms | mono |
| `sfx_door_open` | `sfx_door_open` | A buyable door or debris is cleared | ~350 ms | mono |
| `sfx_buy` | `sfx_buy` | Spending points on a door, wall gun, or machine | ~200 ms | mono |
| `sfx_ammo_buy` | `sfx_ammo_buy` | Buying ammo for a carried wall gun | ~180 ms | mono |
| `sfx_power_on` | `sfx_power_on` | The power switch is flipped | ~700 ms | mono |
| `sfx_perk_ironhide_jingle` | `sfx_perk_ironhide_jingle` | Buying the Ironhide perk machine | ~1.1 s | mono |
| `sfx_perk_quickhands_jingle` | `sfx_perk_quickhands_jingle` | Buying the Quick Hands perk machine | ~1.0 s | mono |
| `sfx_perk_rapidpulse_jingle` | `sfx_perk_rapidpulse_jingle` | Buying the Rapid Pulse perk machine | ~1.1 s | mono |
| `sfx_perk_secondwind_jingle` | `sfx_perk_secondwind_jingle` | Buying the Second Wind perk machine | ~1.1 s | mono |
| `sfx_box_open` | `sfx_box_open` | Paying to spin the Mystery Box | ~250 ms | mono |
| `sfx_box_spin` | `sfx_box_spin` | The Mystery Box is cycling guns | ~400 ms | mono |
| `sfx_box_ready` | `sfx_box_ready` | The Mystery Box presents a gun to take | ~300 ms | mono |
| `sfx_teddy_laugh` | `sfx_teddy_laugh` | The teddy bear appears and steals the box | ~700 ms | mono |
| `sfx_box_move` | `sfx_box_move` | The Mystery Box lands at a new location | ~400 ms | mono |
| `sfx_pap_start` | `sfx_pap_start` | Starting a Pack-a-Lunch upgrade | ~350 ms | mono |
| `sfx_pap_done` | `sfx_pap_done` | Pack-a-Lunch finishes and returns the gun | ~500 ms | mono |
| `sfx_powerup_spawn` | `sfx_powerup_spawn` | A power-up drop appears | ~300 ms | mono |
| `sfx_powerup_fullclip` | `sfx_powerup_fullclip` | Picking up Full Clip (max ammo) | ~700 ms | mono |
| `sfx_powerup_twicenice` | `sfx_powerup_twicenice` | Picking up Twice as Nice (double points) | ~650 ms | mono |
| `sfx_powerup_bigboom` | `sfx_powerup_bigboom` | Picking up Big Boom (nuke) | ~800 ms | mono |
| `sfx_powerup_onetap` | `sfx_powerup_onetap` | Picking up One-Tap (insta-kill) | ~650 ms | mono |
| `sfx_powerup_boardblitz` | `sfx_powerup_boardblitz` | Picking up Board Blitz (carpenter) | ~650 ms | mono |
| `sfx_powerup_firesale` | `sfx_powerup_firesale` | Picking up Fire Sale (cheap Mystery Box) | ~700 ms | mono |
| `sfx_trap_buy` | `sfx_trap_buy` | Buying an electric trap (switch click + hum start) | ~250 ms | mono |
| `sfx_trap_start` | `sfx_trap_start` | An electric trap turns on | ~450 ms | mono |
| `sfx_trap_zap` | `sfx_trap_zap` | The electric trap kills a zombie | ~220 ms | mono |
| `sfx_trap_zap_player` | `sfx_trap_zap_player` | The electric trap shocks the player | ~350 ms | mono |
| `sfx_trap_end` | `sfx_trap_end` | An electric trap shuts off | ~300 ms | mono |
| `sfx_trap_ready` | `sfx_trap_ready` | An electric trap finishes its cooldown | ~280 ms | mono |
| `sfx_tele_link` | `sfx_tele_link` | Starting a teleporter link at the stage booth | ~500 ms | mono |
| `sfx_tele_ready` | `sfx_tele_ready` | The lobby pad finishes the teleporter link | ~450 ms | mono |
| `sfx_tele_use` | `sfx_tele_use` | Riding the teleporter to Pack-a-Lunch | ~700 ms | mono |
| `sfx_tele_return` | `sfx_tele_return` | The 30-second Pack-a-Lunch visit ends; players return | ~550 ms | mono |
| `sfx_tele_cool` | `sfx_tele_cool` | The teleporter finishes cooling down | ~300 ms | mono |
| `sfx_gremlin_gas` | `sfx_gremlin_gas` | A Gas Gremlin dies and leaves a poison cloud | ~550 ms | mono |
| `sfx_zombie_gremlin_groan` | `sfx_zombie_gremlin_groan` | A Gas Gremlin calls / crawls | ~550 ms | mono |
| `sfx_egg_hum` | `sfx_egg_hum` | Holding USE on a Meteor-wright rock | ~500 ms | mono |
| `sfx_egg_activate` | `sfx_egg_activate` | A Meteor-wright rock finishes activating | ~450 ms | mono |
| `sfx_egg_complete` | `sfx_egg_complete` | All Meteor-wright rocks are found (before the song) | ~900 ms | mono |
| `mus_egg_placeholder` | `mus_egg_placeholder` | Default song after every Meteor-wright is found (no uploaded track) | ~10.0 s | stereo |
| `sfx_gun_m1911_fire` | `sfx_gun_m1911_fire` | Firing the m1911 | ~147 ms | mono |
| `sfx_gun_m1911_reload` | `sfx_gun_m1911_reload` | Reloading the m1911 | ~396 ms | mono |
| `sfx_gun_python_fire` | `sfx_gun_python_fire` | Firing the python | ~157 ms | mono |
| `sfx_gun_python_reload` | `sfx_gun_python_reload` | Reloading the python | ~405 ms | mono |
| `sfx_gun_cz75_fire` | `sfx_gun_cz75_fire` | Firing the cz75 | ~177 ms | mono |
| `sfx_gun_cz75_reload` | `sfx_gun_cz75_reload` | Reloading the cz75 | ~349 ms | mono |
| `sfx_gun_m14_fire` | `sfx_gun_m14_fire` | Firing the m14 | ~213 ms | mono |
| `sfx_gun_m14_reload` | `sfx_gun_m14_reload` | Reloading the m14 | ~380 ms | mono |
| `sfx_gun_m16_fire` | `sfx_gun_m16_fire` | Firing the m16 | ~198 ms | mono |
| `sfx_gun_m16_reload` | `sfx_gun_m16_reload` | Reloading the m16 | ~261 ms | mono |
| `sfx_gun_commando_fire` | `sfx_gun_commando_fire` | Firing the commando | ~215 ms | mono |
| `sfx_gun_commando_reload` | `sfx_gun_commando_reload` | Reloading the commando | ~423 ms | mono |
| `sfx_gun_famas_fire` | `sfx_gun_famas_fire` | Firing the famas | ~185 ms | mono |
| `sfx_gun_famas_reload` | `sfx_gun_famas_reload` | Reloading the famas | ~380 ms | mono |
| `sfx_gun_aug_fire` | `sfx_gun_aug_fire` | Firing the aug | ~198 ms | mono |
| `sfx_gun_aug_reload` | `sfx_gun_aug_reload` | Reloading the aug | ~350 ms | mono |
| `sfx_gun_galil_fire` | `sfx_gun_galil_fire` | Firing the galil | ~207 ms | mono |
| `sfx_gun_galil_reload` | `sfx_gun_galil_reload` | Reloading the galil | ~422 ms | mono |
| `sfx_gun_fnfal_fire` | `sfx_gun_fnfal_fire` | Firing the fnfal | ~220 ms | mono |
| `sfx_gun_fnfal_reload` | `sfx_gun_fnfal_reload` | Reloading the fnfal | ~288 ms | mono |
| `sfx_gun_g11_fire` | `sfx_gun_g11_fire` | Firing the g11 | ~194 ms | mono |
| `sfx_gun_g11_reload` | `sfx_gun_g11_reload` | Reloading the g11 | ~231 ms | mono |
| `sfx_gun_enfield_fire` | `sfx_gun_enfield_fire` | Firing the enfield | ~205 ms | mono |
| `sfx_gun_enfield_reload` | `sfx_gun_enfield_reload` | Reloading the enfield | ~364 ms | mono |
| `sfx_gun_mp5k_fire` | `sfx_gun_mp5k_fire` | Firing the mp5k | ~120 ms | mono |
| `sfx_gun_mp5k_reload` | `sfx_gun_mp5k_reload` | Reloading the mp5k | ~373 ms | mono |
| `sfx_gun_ak74u_fire` | `sfx_gun_ak74u_fire` | Firing the ak74u | ~115 ms | mono |
| `sfx_gun_ak74u_reload` | `sfx_gun_ak74u_reload` | Reloading the ak74u | ~396 ms | mono |
| `sfx_gun_mpl_fire` | `sfx_gun_mpl_fire` | Firing the mpl | ~100 ms | mono |
| `sfx_gun_mpl_reload` | `sfx_gun_mpl_reload` | Reloading the mpl | ~284 ms | mono |
| `sfx_gun_pm63_fire` | `sfx_gun_pm63_fire` | Firing the pm63 | ~105 ms | mono |
| `sfx_gun_pm63_reload` | `sfx_gun_pm63_reload` | Reloading the pm63 | ~329 ms | mono |
| `sfx_gun_spectre_fire` | `sfx_gun_spectre_fire` | Firing the spectre | ~115 ms | mono |
| `sfx_gun_spectre_reload` | `sfx_gun_spectre_reload` | Reloading the spectre | ~302 ms | mono |
| `sfx_gun_kiparis_fire` | `sfx_gun_kiparis_fire` | Firing the kiparis | ~111 ms | mono |
| `sfx_gun_kiparis_reload` | `sfx_gun_kiparis_reload` | Reloading the kiparis | ~247 ms | mono |
| `sfx_gun_olympia_fire` | `sfx_gun_olympia_fire` | Firing the olympia | ~266 ms | mono |
| `sfx_gun_olympia_reload` | `sfx_gun_olympia_reload` | Reloading the olympia | ~326 ms | mono |
| `sfx_gun_stakeout_fire` | `sfx_gun_stakeout_fire` | Firing the stakeout | ~291 ms | mono |
| `sfx_gun_stakeout_reload` | `sfx_gun_stakeout_reload` | Reloading the stakeout | ~332 ms | mono |
| `sfx_gun_spas12_fire` | `sfx_gun_spas12_fire` | Firing the spas12 | ~279 ms | mono |
| `sfx_gun_spas12_reload` | `sfx_gun_spas12_reload` | Reloading the spas12 | ~429 ms | mono |
| `sfx_gun_hs10_fire` | `sfx_gun_hs10_fire` | Firing the hs10 | ~279 ms | mono |
| `sfx_gun_hs10_reload` | `sfx_gun_hs10_reload` | Reloading the hs10 | ~227 ms | mono |
| `sfx_gun_hk21_fire` | `sfx_gun_hk21_fire` | Firing the hk21 | ~229 ms | mono |
| `sfx_gun_hk21_reload` | `sfx_gun_hk21_reload` | Reloading the hk21 | ~254 ms | mono |
| `sfx_gun_rpk_fire` | `sfx_gun_rpk_fire` | Firing the rpk | ~227 ms | mono |
| `sfx_gun_rpk_reload` | `sfx_gun_rpk_reload` | Reloading the rpk | ~442 ms | mono |
| `sfx_gun_stoner63_fire` | `sfx_gun_stoner63_fire` | Firing the stoner63 | ~219 ms | mono |
| `sfx_gun_stoner63_reload` | `sfx_gun_stoner63_reload` | Reloading the stoner63 | ~372 ms | mono |
| `sfx_gun_dragunov_fire` | `sfx_gun_dragunov_fire` | Firing the dragunov | ~339 ms | mono |
| `sfx_gun_dragunov_reload` | `sfx_gun_dragunov_reload` | Reloading the dragunov | ~346 ms | mono |
| `sfx_gun_l96a1_fire` | `sfx_gun_l96a1_fire` | Firing the l96a1 | ~349 ms | mono |
| `sfx_gun_l96a1_reload` | `sfx_gun_l96a1_reload` | Reloading the l96a1 | ~267 ms | mono |
| `sfx_gun_china_lake_fire` | `sfx_gun_china_lake_fire` | Firing the china_lake | ~394 ms | mono |
| `sfx_gun_china_lake_reload` | `sfx_gun_china_lake_reload` | Reloading the china_lake | ~303 ms | mono |
| `sfx_gun_m72_law_fire` | `sfx_gun_m72_law_fire` | Firing the m72_law | ~427 ms | mono |
| `sfx_gun_m72_law_reload` | `sfx_gun_m72_law_reload` | Reloading the m72_law | ~292 ms | mono |
| `sfx_gun_crossbow_fire` | `sfx_gun_crossbow_fire` | Firing the crossbow | ~174 ms | mono |
| `sfx_gun_crossbow_reload` | `sfx_gun_crossbow_reload` | Reloading the crossbow | ~323 ms | mono |
| `sfx_gun_ballistic_knife_fire` | `sfx_gun_ballistic_knife_fire` | Firing the ballistic_knife | ~199 ms | mono |
| `sfx_gun_ballistic_knife_reload` | `sfx_gun_ballistic_knife_reload` | Reloading the ballistic_knife | ~336 ms | mono |
| `sfx_gun_raygum_fire` | `sfx_gun_raygum_fire` | Firing the raygum | ~276 ms | mono |
| `sfx_gun_raygum_reload` | `sfx_gun_raygum_reload` | Reloading the raygum | ~231 ms | mono |
| `sfx_gun_thundergunk_fire` | `sfx_gun_thundergunk_fire` | Firing the thundergunk | ~305 ms | mono |
| `sfx_gun_thundergunk_reload` | `sfx_gun_thundergunk_reload` | Reloading the thundergunk | ~261 ms | mono |
| `sfx_gun_wunderwaffle_fire` | `sfx_gun_wunderwaffle_fire` | Firing the wunderwaffle | ~305 ms | mono |
| `sfx_gun_wunderwaffle_reload` | `sfx_gun_wunderwaffle_reload` | Reloading the wunderwaffle | ~431 ms | mono |
| `sfx_gun_winters_growl_fire` | `sfx_gun_winters_growl_fire` | Firing the winters_growl | ~278 ms | mono |
| `sfx_gun_winters_growl_reload` | `sfx_gun_winters_growl_reload` | Reloading the winters_growl | ~240 ms | mono |

Total unique sounds: **152**.

## New equipment, Film Feels, and short-circuit

| Sound ID | File name (no extension) | When it plays | Suggested length | Channels |
| --- | --- | --- | --- | --- |
| `sfx_nade_pin` | `sfx_nade_pin` | Pulling the pin on a frag or Cling-tex (arms, does not cook) | ~220 ms | mono |
| `sfx_nade_cook` | `sfx_nade_cook` | Cooking starts when aim is held on an armed grenade | ~180 ms | mono |
| `sfx_nade_throw` | `sfx_nade_throw` | Releasing aim throws the armed grenade | ~250 ms | mono |
| `sfx_nade_bounce` | `sfx_nade_bounce` | A thrown frag bounces off a wall or the floor | ~160 ms | mono |
| `sfx_nade_explode` | `sfx_nade_explode` | A frag grenade detonates (unique from launcher sfx_explode) | ~550 ms | mono |
| `sfx_sticky_stick` | `sfx_sticky_stick` | A Cling-tex sticks to a zombie or a surface | ~200 ms | mono |
| `sfx_clay_place` | `sfx_clay_place` | Planting a claymore | ~280 ms | mono |
| `sfx_clay_beep` | `sfx_clay_beep` | Claymore trigger beep just before it detonates | ~180 ms | mono |
| `sfx_clay_explode` | `sfx_clay_explode` | A claymore detonates (unique from frag and launcher) | ~500 ms | mono |
| `sfx_feel_pickup` | `sfx_feel_pickup` | A Film Feel reel is collected | ~350 ms | mono |
| `sfx_feel_complete` | `sfx_feel_complete` | All Film Feels collected: teleporter shorts and unlocks | ~900 ms | mono |
| `sfx_tele_short` | `sfx_tele_short` | Short-circuit crackle when the free teleporter unlocks | ~700 ms | mono |

The loader (`src/game/audio.ts`) reads `public/assets/sounds/manifest.json`, tries `.ogg` first, then `.mp3`. If a file is missing it falls back to a tiny live synth blip so the game still runs.


## Online co-op (no new files)

Online games reuse the same sounds. Each player hears every gunshot, hit and explosion, but only their own buy, deny, reload, perk and hurt sounds, so the shop noises of three teammates don't stack up.
