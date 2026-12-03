#!/usr/bin/env python3
"""Generate unique placeholder SFX/music as WAV, then OGG Vorbis + MP3.
Each sound ID gets its own seeded timbre so no two events share a sample."""
from __future__ import annotations
import hashlib, json, math, os, struct, subprocess, sys, wave
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public' / 'assets' / 'sounds'
SR = 44100
GUNS = ['m1911','python','cz75','m14','m16','commando','famas','aug','galil','fnfal','g11','enfield',
        'mp5k','ak74u','mpl','pm63','spectre','kiparis','olympia','stakeout','spas12','hs10',
        'hk21','rpk','stoner63','dragunov','l96a1','china_lake','m72_law','crossbow','ballistic_knife',
        'raygum','thundergunk','wunderwaffle','winters_growl']
GUN_CLASS = {
    **{k:'pistol' for k in ['m1911','python','cz75']},
    **{k:'smg' for k in ['mp5k','ak74u','mpl','pm63','spectre','kiparis']},
    **{k:'rifle' for k in ['m14','m16','commando','famas','aug','galil','fnfal','g11','enfield']},
    **{k:'shotgun' for k in ['olympia','stakeout','spas12','hs10']},
    **{k:'lmg' for k in ['hk21','rpk','stoner63']},
    **{k:'sniper' for k in ['dragunov','l96a1']},
    **{k:'launcher' for k in ['china_lake','m72_law']},
    **{k:'special' for k in ['crossbow','ballistic_knife']},
    **{k:'wonder' for k in ['raygum','thundergunk','wunderwaffle','winters_growl']},
}

def seed_of(s: str) -> int:
    return int(hashlib.sha256(s.encode()).hexdigest()[:16], 16)

class Rng:
    def __init__(self, seed: int):
        self.s = seed & 0xffffffffffffffff
    def u(self):
        self.s = (self.s * 6364136223846793005 + 1) & 0xffffffffffffffff
        return (self.s >> 11) / float(1<<53)
    def range(self, a, b):
        return a + (b-a)*self.u()
    def i(self, a, b):
        return int(self.range(a, b+1-1e-9))

def clip(x):
    return -1.0 if x < -1 else 1.0 if x > 1 else x

def env(t, a, d, s, r, dur):
    if t < a: return t/a if a>0 else 1
    if t < a+d: return 1 - (1-s)*((t-a)/d if d else 0)
    if t < dur-r: return s
    if t < dur: return s * (1 - (t-(dur-r))/r if r else 0)
    return 0

def sine(ph): return math.sin(ph)
def square(ph): return 1.0 if math.sin(ph) >= 0 else -1.0
def saw(ph):
    x = (ph / (2*math.pi)) % 1
    return 2*x - 1
def tri(ph):
    x = (ph / (2*math.pi)) % 1
    return 4*x-1 if x<0.5 else 3-4*x
def noise(rng): return rng.range(-1,1)

OSC = {'sine': sine, 'square': square, 'saw': saw, 'tri': tri, 'triangle': tri}

def render(id_, seconds, stereo, fn):
    n = max(1, int(SR * seconds))
    if stereo:
        L = [0.0]*n; R = [0.0]*n
        fn(L, R, n, SR)
        return L, R
    mono = [0.0]*n
    fn(mono, n, SR)
    return mono

def write_wav(path: Path, data, stereo=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    if stereo:
        L, R = data
        n = len(L)
        with wave.open(str(path), 'w') as w:
            w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
            frames = bytearray()
            for i in range(n):
                frames += struct.pack('<hh', int(clip(L[i])*32767), int(clip(R[i])*32767))
            w.writeframes(frames)
    else:
        with wave.open(str(path), 'w') as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
            w.writeframes(b''.join(struct.pack('<h', int(clip(s)*32767)) for s in data))

# ---------- recipes ----------
def gun_fire(kind, sid):
    rng = Rng(seed_of(sid))
    cls = GUN_CLASS.get(kind, 'rifle')
    base = {
        'pistol': (190, 0.16, 0.7, 900),
        'smg': (220, 0.11, 0.55, 1200),
        'rifle': (140, 0.20, 0.8, 700),
        'shotgun': (80, 0.28, 1.0, 400),
        'lmg': (110, 0.22, 0.85, 600),
        'sniper': (100, 0.32, 0.9, 500),
        'launcher': (70, 0.40, 1.0, 200),
        'special': (300, 0.18, 0.5, 1500),
        'wonder': (420, 0.30, 0.6, 800),
    }[cls]
    freq, dur, punch, hp = base
    freq *= rng.range(0.86, 1.16)
    dur *= rng.range(0.9, 1.12)
    click_f = rng.range(1800, 4200)
    body_f = freq * rng.range(0.45, 0.7)
    def fn(buf, n, sr):
        ph=ph2=ph3=0
        for i in range(n):
            t=i/sr
            e = math.exp(-t * (14 + rng.range(0,8)))
            click = math.sin(2*math.pi*click_f*t) * math.exp(-t*80) * 0.35
            body = (math.sin(2*math.pi*freq*t) + 0.5*math.sin(2*math.pi*body_f*t)) * e * 0.55
            nse = rng.range(-1,1) * math.exp(-t*(8+punch*6)) * 0.4 * punch
            if cls=='wonder':
                body += math.sin(2*math.pi*(freq*2+t*800)*t) * math.exp(-t*6) * 0.25
            if cls=='shotgun' or cls=='launcher':
                nse *= 1.4
            buf[i] = clip(body + click + nse)
    return dur, False, fn

def gun_reload(kind, sid):
    rng = Rng(seed_of(sid))
    dur = rng.range(0.22, 0.45)
    f1, f2 = rng.range(400, 900), rng.range(900, 1800)
    def fn(buf, n, sr):
        for i in range(n):
            t=i/sr
            c1 = math.sin(2*math.pi*f1*t) * math.exp(-((t-0.04)**2)*900) * 0.4
            c2 = math.sin(2*math.pi*f2*t) * math.exp(-((t-dur*0.65)**2)*700) * 0.35
            metal = rng.range(-1,1) * math.exp(-((t-dur*0.3)**2)*400) * 0.15
            buf[i] = clip(c1+c2+metal)
    return dur, False, fn

def tone_evt(sid, seconds, freqs, wave='sine', slide=1.0, vol=0.4):
    rng = Rng(seed_of(sid))
    freqs = [f*rng.range(0.97,1.03) for f in freqs]
    osc = OSC[wave]
    def fn(buf, n, sr):
        for i in range(n):
            t=i/sr
            e = env(t, 0.01, 0.06, 0.5, max(0.04, seconds*0.4), seconds)
            s=0
            for k,f in enumerate(freqs):
                ff = f * (slide ** (t/seconds)) if slide!=1 else f
                s += osc(2*math.pi*ff*t) * (1/(k+1))
            buf[i] = clip(s * e * vol + rng.range(-1,1)*0.02*e)
    return seconds, False, fn

def noisy(sid, seconds, hp_hint=800, vol=0.35):
    rng = Rng(seed_of(sid))
    # simple 1-pole highpass-ish by differentiating-ish noise with decay
    def fn(buf, n, sr):
        prev=0
        cut = hp_hint/sr
        for i in range(n):
            t=i/sr
            e = math.exp(-t*(5+rng.range(0,6)))
            x = rng.range(-1,1)
            y = x - prev; prev=x
            buf[i] = clip(y * e * vol)
    return seconds, False, fn

def jingle(sid, notes, seconds=1.2, wave='triangle'):
    rng = Rng(seed_of(sid))
    notes = [n*rng.range(0.99,1.01) for n in notes]
    step = seconds/len(notes)
    osc = OSC[wave]
    def fn(buf, n, sr):
        for i in range(n):
            t=i/sr
            k=min(len(notes)-1, int(t/step))
            lt=t-k*step
            e=env(lt, 0.01, 0.05, 0.5, step*0.4, step)
            buf[i] = clip(osc(2*math.pi*notes[k]*t) * e * 0.4)
    return seconds, False, fn

def laugh(sid, seconds=0.7):
    rng = Rng(seed_of(sid))
    def fn(buf, n, sr):
        for i in range(n):
            t=i/sr
            wob = 220 + 80*math.sin(2*math.pi*8*t) + 40*math.sin(2*math.pi*13*t)
            e = env(t, 0.02, 0.05, 0.6, 0.2, seconds) * (0.6+0.4*math.sin(2*math.pi*6*t))
            buf[i] = clip(math.sin(2*math.pi*wob*t) * e * 0.45 + rng.range(-1,1)*0.05*e)
    return seconds, False, fn

def groan(sid, seconds=0.8):
    rng = Rng(seed_of(sid))
    f = rng.range(70, 130)
    def fn(buf, n, sr):
        ph=0
        for i in range(n):
            t=i/sr
            ff = f * (1 + 0.08*math.sin(2*math.pi*2.2*t))
            e = env(t, 0.05, 0.15, 0.7, 0.25, seconds)
            buf[i] = clip((math.sin(2*math.pi*ff*t)+0.3*math.sin(4*math.pi*ff*t)) * e * 0.35 + rng.range(-1,1)*0.04*e)
    return seconds, False, fn

def bark(sid, seconds=0.35):
    rng = Rng(seed_of(sid))
    f = rng.range(240, 380)
    def fn(buf, n, sr):
        for i in range(n):
            t=i/sr
            e = math.exp(-t*10)
            buf[i] = clip(math.sin(2*math.pi*f*t)*e*0.5 + rng.range(-1,1)*e*0.2)
    return seconds, False, fn

def music_placeholder(sid, seconds=10.0):
    # short original chiptune-ish loop, stereo, not from any real song
    rng = Rng(seed_of(sid))
    # a rising-fourth motif in a made-up mode
    scale = [196, 220, 247, 262, 294, 330, 370, 392]
    melody = [0,2,4,5, 4,2,0,4, 5,7,5,4, 2,0,2,0]
    def fn(L, R, n, sr):
        step = 0.28
        for i in range(n):
            t=i/sr
            k=int((t/step)%len(melody))
            f=scale[melody[k]]
            bass=scale[melody[k]//2]*0.5
            e=0.5+0.5*math.sin(2*math.pi*(1/step)*t)
            pad = math.sin(2*math.pi*f*0.5*t)*0.08
            lead = math.sin(2*math.pi*f*t)*0.22*e + math.sin(2*math.pi*f*2*t)*0.05
            b = math.sin(2*math.pi*bass*t)*0.15
            width = 0.2*math.sin(2*math.pi*0.4*t)
            fade = 1
            if t<0.15: fade=t/0.15
            if t>seconds-0.6: fade=max(0,(seconds-t)/0.6)
            L[i] = clip((lead+b+pad)*(1+width)*fade)
            R[i] = clip((lead+b+pad)*(1-width)*fade)
    return seconds, True, fn

# catalog: (id, when, length_s, channels, builder)
# builder returns (dur, stereo, fn)

def catalog():
    rows = []
    def add(id_, when, length, ch, builder):
        rows.append(dict(id=id_, when=when, length=length, channels=ch, builder=builder, file=id_))

    # UI
    add('ui_click', 'Menu and editor buttons', 0.08, 'mono', lambda s: tone_evt(s, 0.08, [880], 'square', 1, 0.25))
    add('ui_deny', 'Invalid buy or blocked action', 0.18, 'mono', lambda s: tone_evt(s, 0.18, [140, 110], 'square', 0.7, 0.3))
    add('ui_pause', 'Pause menu opens', 0.15, 'mono', lambda s: tone_evt(s, 0.15, [330, 440], 'triangle', 1, 0.25))
    add('ui_back', 'Leaving a menu or returning to the editor', 0.12, 'mono', lambda s: tone_evt(s, 0.12, [440, 330], 'triangle', 1, 0.22))

    # rounds
    add('sfx_round_start', 'A regular round begins', 1.1, 'mono', lambda s: tone_evt(s, 1.1, [98, 147], 'saw', 1.8, 0.28))
    add('sfx_round_end', 'The last zombie of a regular round dies', 0.8, 'mono', lambda s: tone_evt(s, 0.8, [330, 392, 494], 'triangle', 1.4, 0.28))
    add('sfx_dog_round_start', 'A dog / hellhound round begins', 1.4, 'mono', lambda s: tone_evt(s, 1.4, [82, 123, 196], 'saw', 2.2, 0.32))
    add('sfx_dog_round_end', 'The last dog of a dog round dies (before Max Ammo)', 0.9, 'mono', lambda s: tone_evt(s, 0.9, [196, 247, 330], 'triangle', 1.5, 0.28))
    add('sfx_game_over', 'All players are down and the game ends', 1.6, 'mono', lambda s: tone_evt(s, 1.6, [110, 98, 82], 'saw', 0.5, 0.3))

    # player
    add('sfx_player_hurt', 'The player takes damage', 0.2, 'mono', lambda s: tone_evt(s, 0.2, [90, 70], 'square', 0.6, 0.35))
    add('sfx_player_down', 'The player is downed', 0.6, 'mono', lambda s: tone_evt(s, 0.6, [100, 70, 50], 'saw', 0.5, 0.3))
    add('sfx_player_revive', 'A downed player is revived', 0.5, 'mono', lambda s: tone_evt(s, 0.5, [262, 330, 392], 'triangle', 1, 0.28))
    add('sfx_player_knife', 'Melee / knife hit', 0.16, 'mono', lambda s: noisy(s, 0.16, 1200, 0.3))

    # hits
    add('sfx_zombie_hit', 'A bullet hits a zombie body', 0.08, 'mono', lambda s: tone_evt(s, 0.08, [180], 'square', 1, 0.18))
    add('sfx_zombie_hit_head', 'A bullet hits a zombie head', 0.1, 'mono', lambda s: tone_evt(s, 0.1, [320, 480], 'square', 1, 0.22))
    add('sfx_zombie_kill', 'A zombie dies (body shot / knife)', 0.22, 'mono', lambda s: tone_evt(s, 0.22, [140, 90], 'saw', 0.5, 0.25))
    add('sfx_zombie_kill_head', 'A zombie dies to a headshot', 0.26, 'mono', lambda s: tone_evt(s, 0.26, [200, 140, 90], 'saw', 0.45, 0.28))
    add('sfx_bullet_impact_wall', 'A bullet hits a wall or solid prop', 0.1, 'mono', lambda s: noisy(s, 0.1, 1800, 0.25))
    add('sfx_explode', 'An explosive weapon detonates', 0.45, 'mono', lambda s: noisy(s, 0.45, 80, 0.5))
    add('sfx_explode_big', 'A Big Boom (nuke) power-up detonates', 0.7, 'mono', lambda s: noisy(s, 0.7, 60, 0.55))

    # zombies / dogs
    for i in range(1,5):
        add(f'sfx_zombie_groan_{i}', f'A walker or brute groan (variant {i})', 0.8, 'mono', lambda s, i=i: groan(s, 0.7+i*0.05))
    add('sfx_zombie_tear', 'A zombie tears a window board', 0.2, 'mono', lambda s: noisy(s, 0.2, 300, 0.28))
    add('sfx_zombie_attack', 'A zombie swipe hits or winds up', 0.22, 'mono', lambda s: tone_evt(s, 0.22, [90, 60], 'saw', 0.8, 0.25))
    add('sfx_zombie_enter', 'A zombie climbs in through a window', 0.3, 'mono', lambda s: noisy(s, 0.3, 400, 0.22))
    add('sfx_dog_bark_1', 'A dog barks (variant 1)', 0.32, 'mono', lambda s: bark(s, 0.32))
    add('sfx_dog_bark_2', 'A dog barks (variant 2)', 0.36, 'mono', lambda s: bark(s, 0.38))
    add('sfx_dog_attack', 'A dog leap / bite', 0.24, 'mono', lambda s: bark(s, 0.24))

    # world
    add('sfx_window_board', 'The player nails a board onto a window', 0.12, 'mono', lambda s: tone_evt(s, 0.12, [320, 280], 'square', 1, 0.22))
    add('sfx_door_open', 'A buyable door or debris is cleared', 0.35, 'mono', lambda s: noisy(s, 0.35, 250, 0.3))
    add('sfx_buy', 'Spending points on a door, wall gun, or machine', 0.2, 'mono', lambda s: tone_evt(s, 0.2, [660, 990], 'triangle', 1, 0.28))
    add('sfx_ammo_buy', 'Buying ammo for a carried wall gun', 0.18, 'mono', lambda s: tone_evt(s, 0.18, [520, 780], 'triangle', 1, 0.24))
    add('sfx_power_on', 'The power switch is flipped', 0.7, 'mono', lambda s: tone_evt(s, 0.7, [80, 160, 240], 'saw', 3.5, 0.3))

    # perks (parody ids)
    add('sfx_perk_ironhide_jingle', 'Buying the Ironhide perk machine', 1.1, 'mono', lambda s: jingle(s, [262, 330, 392, 523], 1.1))
    add('sfx_perk_quickhands_jingle', 'Buying the Quick Hands perk machine', 1.0, 'mono', lambda s: jingle(s, [392, 440, 494, 587], 1.0, 'sine'))
    add('sfx_perk_rapidpulse_jingle', 'Buying the Rapid Pulse perk machine', 1.05, 'mono', lambda s: jingle(s, [294, 370, 294, 440], 1.05, 'square'))
    add('sfx_perk_secondwind_jingle', 'Buying the Second Wind perk machine', 1.15, 'mono', lambda s: jingle(s, [196, 247, 294, 392], 1.15, 'triangle'))

    # box / pap
    add('sfx_box_open', 'Paying to spin the Mystery Box', 0.25, 'mono', lambda s: tone_evt(s, 0.25, [200, 400], 'triangle', 2, 0.28))
    add('sfx_box_spin', 'The Mystery Box is cycling guns', 0.4, 'mono', lambda s: tone_evt(s, 0.4, [300, 450, 600], 'square', 1.6, 0.18))
    add('sfx_box_ready', 'The Mystery Box presents a gun to take', 0.3, 'mono', lambda s: tone_evt(s, 0.3, [440, 660], 'triangle', 1, 0.28))
    add('sfx_teddy_laugh', 'The teddy bear appears and steals the box', 0.7, 'mono', lambda s: laugh(s, 0.7))
    add('sfx_box_move', 'The Mystery Box lands at a new location', 0.4, 'mono', lambda s: tone_evt(s, 0.4, [180, 240], 'sine', 0.8, 0.25))
    add('sfx_pap_start', 'Starting a Pack-a-Lunch upgrade', 0.35, 'mono', lambda s: tone_evt(s, 0.35, [200, 300, 500], 'saw', 2, 0.28))
    add('sfx_pap_done', 'Pack-a-Lunch finishes and returns the gun', 0.5, 'mono', lambda s: jingle(s, [330, 415, 554], 0.5))

    # power-ups
    add('sfx_powerup_spawn', 'A power-up drop appears', 0.3, 'mono', lambda s: tone_evt(s, 0.3, [523, 659], 'sine', 1.2, 0.25))
    add('sfx_powerup_fullclip', 'Picking up Full Clip (max ammo)', 0.7, 'mono', lambda s: jingle(s, [392, 494, 587, 784], 0.7))
    add('sfx_powerup_twicenice', 'Picking up Twice as Nice (double points)', 0.65, 'mono', lambda s: jingle(s, [330, 392, 330, 523], 0.65, 'sine'))
    add('sfx_powerup_bigboom', 'Picking up Big Boom (nuke)', 0.8, 'mono', lambda s: jingle(s, [196, 247, 196, 147], 0.8, 'saw'))
    add('sfx_powerup_onetap', 'Picking up One-Tap (insta-kill)', 0.65, 'mono', lambda s: jingle(s, [523, 392, 659], 0.65, 'triangle'))
    add('sfx_powerup_boardblitz', 'Picking up Board Blitz (carpenter)', 0.65, 'mono', lambda s: jingle(s, [262, 330, 262, 392], 0.65))

    add('sfx_powerup_firesale', 'Picking up Fire Sale (cheap Mystery Box)', 0.7, 'mono', lambda s: jingle(s, [392, 330, 392, 523], 0.7, 'square'))

    # electric traps
    add('sfx_trap_buy', 'Buying an electric trap (switch click + hum start)', 0.25, 'mono', lambda s: tone_evt(s, 0.25, [880, 440, 220], 'square', 1.2, 0.28))
    add('sfx_trap_start', 'An electric trap turns on', 0.45, 'mono', lambda s: tone_evt(s, 0.45, [180, 360, 720], 'saw', 3.2, 0.3))
    add('sfx_trap_zap', 'The electric trap kills a zombie', 0.22, 'mono', lambda s: noisy(s, 0.22, 900, 0.4))
    add('sfx_trap_zap_player', 'The electric trap shocks the player', 0.35, 'mono', lambda s: tone_evt(s, 0.35, [120, 80, 200], 'square', 0.7, 0.35))
    add('sfx_trap_end', 'An electric trap shuts off', 0.3, 'mono', lambda s: tone_evt(s, 0.3, [360, 180, 90], 'saw', 0.6, 0.25))
    add('sfx_trap_ready', 'An electric trap finishes its cooldown', 0.28, 'mono', lambda s: tone_evt(s, 0.28, [520, 780], 'triangle', 1.1, 0.25))

    # teleporter
    add('sfx_tele_link', 'Starting a teleporter link at the stage booth', 0.5, 'mono', lambda s: tone_evt(s, 0.5, [220, 330, 440], 'sine', 2.0, 0.28))
    add('sfx_tele_ready', 'The lobby pad finishes the teleporter link', 0.45, 'mono', lambda s: jingle(s, [330, 440, 550], 0.45, 'sine'))
    add('sfx_tele_use', 'Riding the teleporter to Pack-a-Lunch', 0.7, 'mono', lambda s: tone_evt(s, 0.7, [110, 220, 440, 880], 'saw', 2.4, 0.3))
    add('sfx_tele_return', 'The 30-second Pack-a-Lunch visit ends; players return', 0.55, 'mono', lambda s: tone_evt(s, 0.55, [880, 440, 220, 110], 'saw', 1.8, 0.28))
    add('sfx_tele_cool', 'The teleporter finishes cooling down', 0.3, 'mono', lambda s: tone_evt(s, 0.3, [247, 330], 'triangle', 1, 0.24))

    # gas gremlins
    add('sfx_gremlin_gas', 'A Gas Gremlin dies and leaves a poison cloud', 0.55, 'mono', lambda s: noisy(s, 0.55, 160, 0.35))
    add('sfx_zombie_gremlin_groan', 'A Gas Gremlin calls / crawls', 0.7, 'mono', lambda s: groan(s, 0.55))

    # easter egg
    add('sfx_egg_hum', 'Holding USE on a Meteor-wright rock', 0.5, 'mono', lambda s: tone_evt(s, 0.5, [220, 330], 'sine', 1.1, 0.2))
    add('sfx_egg_activate', 'A Meteor-wright rock finishes activating', 0.45, 'mono', lambda s: tone_evt(s, 0.45, [330, 495, 660], 'sine', 1, 0.3))
    add('sfx_egg_complete', 'All Meteor-wright rocks are found (before the song)', 0.9, 'mono', lambda s: jingle(s, [262, 330, 392, 523, 659], 0.9, 'sine'))
    add('mus_egg_placeholder', 'Default song after every Meteor-wright is found (no uploaded track)', 10.0, 'stereo', lambda s: music_placeholder(s, 10.0))

    # guns
    for g in GUNS:
        add(f'sfx_gun_{g}_fire', f'Firing the {g}', 0.22, 'mono', lambda s, g=g: gun_fire(g, s))
        add(f'sfx_gun_{g}_reload', f'Reloading the {g}', 0.35, 'mono', lambda s, g=g: gun_reload(g, s))
    return rows

def encode(wav: Path, ogg: Path, mp3: Path, stereo: bool):
    ch = 'stereo' if stereo else 'mono'
    subprocess.check_call(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(wav),
        '-c:a','libvorbis','-q:a','4',str(ogg)])
    subprocess.check_call(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(wav),
        '-c:a','libmp3lame','-q:a','4',str(mp3)])

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    tmp = OUT / '_wav'
    tmp.mkdir(exist_ok=True)
    rows = catalog()
    # uniqueness check
    ids = [r['id'] for r in rows]
    assert len(ids)==len(set(ids)), 'duplicate sound ids'
    print('synthesizing', len(rows), 'sounds')
    jobs = []
    for r in rows:
        sid, ch = r['id'], r['channels']=='stereo'
        dur, stereo, fn = r['builder'](sid)
        r['length'] = round(dur, 3)
        data = render(sid, dur, stereo, fn)
        wav = tmp / (sid + '.wav')
        write_wav(wav, data, stereo)
        jobs.append((wav, OUT/(sid+'.ogg'), OUT/(sid+'.mp3'), stereo))
    print('encoding', len(jobs), 'ogg+mp3')
    def enc(job):
        wav, ogg, mp3, stereo = job
        encode(wav, ogg, mp3, stereo)
        return ogg.name
    with ThreadPoolExecutor(max_workers=4) as ex:
        list(ex.map(enc, jobs))
    # cleanup wavs
    for wav,_,_,_ in jobs:
        try: wav.unlink()
        except: pass
    try: tmp.rmdir()
    except: pass
    man = {
        'version': 1,
        'format': 'ogg+mp3',
        'sampleRate': SR,
        'readme': 'Placeholder sounds, uniquely synthesized per ID. Prefer .ogg, fall back to .mp3. Replace a file with the same name to use your own recording. See SOUNDS.md.',
        'sounds': { r['id']: {'file': r['file'], 'channels': r['channels'], 'when': r['when'], 'lengthMs': int(r['length']*1000)} for r in rows }
    }
    (OUT / 'manifest.json').write_text(json.dumps(man, indent=2) + '\n')
    # SOUNDS.md
    lines = [
        '# Groanyard sound list',
        '',
        'Placeholder sounds ship as **OGG Vorbis 44.1 kHz** (preferred) plus an **MP3** fallback for older iOS. Mono for SFX, stereo for music. Drop your own recording in `public/assets/sounds/` using the same file name (both `.ogg` and `.mp3` if you can) — no code change needed.',
        '',
        'Every event has its own unique sample. Nothing is reused across different events.',
        '',
        '| Sound ID | File name (no extension) | When it plays | Suggested length | Channels |',
        '| --- | --- | --- | --- | --- |',
    ]
    for r in rows:
        ms = int(r['length']*1000)
        sug = f'~{ms} ms' if ms < 1000 else f'~{r["length"]:.1f} s'
        lines.append(f"| `{r['id']}` | `{r['file']}` | {r['when']} | {sug} | {r['channels']} |")
    lines += [
        '',
        f'Total unique sounds: **{len(rows)}**.',
        '',
        'The loader (`src/game/audio.ts`) reads `public/assets/sounds/manifest.json`, tries `.ogg` first, then `.mp3`. If a file is missing it falls back to a tiny live synth blip so the game still runs.',
        '',
    ]
    (ROOT / 'SOUNDS.md').write_text('\n'.join(lines) + '\n')
    print('wrote', len(rows), 'sounds and SOUNDS.md')

if __name__ == '__main__':
    main()
