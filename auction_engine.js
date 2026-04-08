let autoTriggered = false;

// 🚩 NEXT PLAYER - Force Skip Logic
async function moveToNextPlayerAuto() {
    console.log("Moving to Next Player...");
    
    if (typeof _supabase === 'undefined' || typeof roomCode === 'undefined') {
        console.error("Critical Error: Supabase or RoomCode not defined!");
        return alert("Connection Error! Refresh the page mapla.");
    }

    try {
        // Find existing state ID and current player first
        const { data: stateData, error: stateErr } = await _supabase.from('auction_state').select('*').limit(1).single();
        if(stateErr) throw new Error("Auction state record not found! Check your database table.");
        
        const stateId = stateData.id;
        const currentActive = stateData.active_player;

        // 1. Fetch current sold players once
        const { data: squads, error: squadErr } = await _supabase.from('squads').select('players').eq('room_code', roomCode);
        if(squadErr) throw squadErr;

        let soldNames = new Set();
        if(squads) {
            squads.forEach(t => (t.players || []).forEach(p => {
                const parsed = typeof p === 'string' ? JSON.parse(p) : p;
                soldNames.add(parsed.name);
            }));
        }

        // 2. Find next available player (Skipping the current one and all sold ones)
        let currentIndex = CRICKET_PLAYERS.findIndex(p => p.name === currentActive);
        if (currentActive === "READY") currentIndex = -1; // Start from first player

        let nextP = null;
        // Search from current index to the end
        for (let i = currentIndex + 1; i < CRICKET_PLAYERS.length; i++) {
            if (!soldNames.has(CRICKET_PLAYERS[i].name)) {
                nextP = CRICKET_PLAYERS[i];
                break;
            }
        }

        // Fallback: If we reached the end, check for unsold players we skipped at the beginning
        if (!nextP) {
            for (let i = 0; i <= currentIndex; i++) {
                if (!soldNames.has(CRICKET_PLAYERS[i].name) && CRICKET_PLAYERS[i].name !== currentActive) {
                    nextP = CRICKET_PLAYERS[i];
                    break;
                }
            }
        }
        
        if (!nextP) {
            await _supabase.from('auction_state').update({ 
                active_player: "FINISH", 
                current_bid: 0, 
                high_bidder: "NONE", 
                timer_ends_at: null 
            }).eq('id', stateId);
            return alert("Auction Over! All players sold.");
        }
        
        // Atomic Timer Sync: 10 seconds from now (ISO string)
        const endAt = new Date(Date.now() + 10500).toISOString(); 

        // 3. Update Database
        const { error: updateErr } = await _supabase.from('auction_state').update({ 
            active_player: nextP.name, 
            current_bid: Math.round(nextP.base * 100), 
            high_bidder: "NONE", 
            timer_ends_at: endAt 
        }).eq('id', stateId);

        if(updateErr) throw updateErr;
        console.log("Successfully moved to: " + nextP.name);

    } catch (err) {
        console.error("Auction Engine Error:", err);
        alert("Sync Error: " + err.message);
    }
}

// 🚩 AUTOMATIC HANDLING (SOLD/UNSOLD)
async function processEndOfTimer() {
    if (autoTriggered) return;
    autoTriggered = true;

    try {
        const { data: d } = await _supabase.from('auction_state').select('*').limit(1).single();
        if (!d || d.active_player === "READY" || d.active_player === "FINISH") { 
            autoTriggered = false; 
            return; 
        }

        const overlay = document.getElementById('status-overlay');
        const pObj = CRICKET_PLAYERS.find(x => x.name === d.active_player);
        
        if(overlay) {
            document.getElementById('status-player').innerText = d.active_player + (pObj?.is_overseas ? " (OS)" : "");
            
            if (!d.high_bidder || d.high_bidder === "NONE") {
                document.getElementById('status-title').innerText = "UNSOLD";
                document.getElementById('status-title').style.color = "var(--red)";
                document.getElementById('status-details').innerText = "SKIPPING...";
            } else {
                document.getElementById('status-title').innerText = "SOLD";
                document.getElementById('status-title').style.color = "var(--theme)";
                const price = d.current_bid / 100;
                document.getElementById('status-details').innerText = `${d.high_bidder} • ₹${price.toFixed(2)} CR`;

                const { data: team } = await _supabase.from('squads')
                    .select('*')
                    .eq('team_name', d.high_bidder)
                    .eq('room_code', roomCode)
                    .single();
                    
                if (team) {
                    const entry = JSON.stringify({ 
                        name: d.active_player, 
                        role: pObj?.role, 
                        price: price, 
                        isOS: pObj?.is_overseas 
                    });
                    await _supabase.from('squads').update({ 
                        purse: team.purse - price, 
                        players: [...(team.players || []), entry] 
                    }).eq('id', team.id);
                }
            }
            overlay.style.display = "flex";
        }

        // Direct transition logic
        setTimeout(async () => {
            if(overlay) overlay.style.display = "none";
            autoTriggered = false;
            await moveToNextPlayerAuto(); 
        }, 2500);

    } catch (err) {
        console.error("End Timer Error:", err);
        autoTriggered = false;
    }
}
