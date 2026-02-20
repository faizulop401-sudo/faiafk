const { Client, GatewayIntentBits, Partials, SlashCommandBuilder, REST, Routes,
ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js')
const mineflayer = require('mineflayer')
const fs = require('fs')

const DISCORD_TOKEN = "MTQ3MTU4MTQ2MTQ2NjMxNjkyMQ.Gg_R65.gMupqjmtfg88RtYuUuFwVC2uz1aCN2DgfA8_SU"
const CLIENT_ID = "1471581461466316921"
const GUILD_ID = "1442528228899033120"
const OWNER_ID = "1337072107775066163"

const LOG_CHANNEL_ID = "1473425452860313871"
const CONSOLE_CHANNEL_ID = "1473423594108223711"

let activeBots = {}
let killedIPs = {}
if (fs.existsSync('killed.json')) killedIPs = JSON.parse(fs.readFileSync('killed.json'))

function saveKilled() { fs.writeFileSync('killed.json', JSON.stringify(killedIPs)) }

let cooldowns = {}
let vipUsers = {}
if (fs.existsSync('cooldown.json')) cooldowns = JSON.parse(fs.readFileSync('cooldown.json'))
if (fs.existsSync('vip.json')) vipUsers = JSON.parse(fs.readFileSync('vip.json'))

function saveCooldown() { fs.writeFileSync('cooldown.json', JSON.stringify(cooldowns)) }
function saveVip() { fs.writeFileSync('vip.json', JSON.stringify(vipUsers)) }

function generateRandomName() {
    const chars = "abcdefghijklmnopqrstuvwxyz0123456789"
    let result = ""
    for (let i = 0; i < 4; i++) result += chars.charAt(Math.floor(Math.random() * chars.length))
    return "fai_afk_" + result
}

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.DirectMessages,
        GatewayIntentBits.MessageContent
    ],
    partials: [Partials.Channel]
})

const commands = [
    new SlashCommandBuilder().setName('bot').setDescription('Use AFK bot (1 time per 24h)'),
    new SlashCommandBuilder().setName('bot2').setDescription('Get unlimited bot'),
    new SlashCommandBuilder().setName('tagged').setDescription('Set tagged channel (Owner only)'),
    new SlashCommandBuilder()
        .setName('vip_adder')
        .setDescription('Add VIP user (Owner only)')
        .addUserOption(option =>
            option.setName('user')
            .setDescription('Select user to give VIP')
            .setRequired(true)
        ),
    new SlashCommandBuilder()
        .setName('botul')
        .setDescription('Owner only mass bot join (0-50)')
        .addIntegerOption(option =>
            option.setName('amount')
            .setDescription('Amount of bots (0-50)')
            .setRequired(true)
        )
].map(command => command.toJSON())

const rest = new REST({ version: '10' }).setToken(DISCORD_TOKEN)
;(async () => {
    await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands })
})()

client.on('interactionCreate', async interaction => {
    if (!interaction.isChatInputCommand() && !interaction.isButton()) return

    const userId = interaction.user.id
    const now = Date.now()

    // VIP ADDER
    if (interaction.isChatInputCommand() && interaction.commandName === 'vip_adder') {
        if (userId !== OWNER_ID) return interaction.reply({ content: "❌ Only the owner can add VIPs.", ephemeral: true })
        const selectedUser = interaction.options.getUser('user')
        if (!vipUsers[selectedUser.id]) {
            vipUsers[selectedUser.id] = true
            saveVip()
            return interaction.reply({ content: `✅ ${selectedUser.username} is now a VIP!`, ephemeral: false })
        } else {
            return interaction.reply({ content: `⚠️ ${selectedUser.username} is already a VIP.`, ephemeral: true })
        }
    }

    // BOT COMMAND
    if (interaction.isChatInputCommand() && (interaction.commandName === 'bot' || interaction.commandName === 'bot2')) {
        if (killedIPs["global"]) return interaction.reply({ content: "❌ This IP is killed.", ephemeral: true })

        if (userId !== OWNER_ID && !vipUsers[userId] && interaction.commandName === 'bot') {
            if (cooldowns[userId] && now - cooldowns[userId] < 86400000) {
                return interaction.reply({ content: "⏳ Please try the bot again after 24 hours.", ephemeral: true })
            }
            cooldowns[userId] = now
            saveCooldown()
        }

        await interaction.reply({ content: "📩 Check your DM.", ephemeral: true })
        const dm = await interaction.user.createDM()
        dm.send(`🤖 Hello! I am fai_afk MC_AFK bot.

📡 Send your server IP like:
\`play.examplemc.fun:25565\``)

        const filter = m => m.author.id === userId
        dm.awaitMessages({ filter, max: 1, time: 120000 }).then(collected => {
            const input = collected.first().content
            const [host, port] = input.split(":")
            if (killedIPs[host]) return dm.send("❌ This IP is permanently killed.")
            dm.send("🚀 Trying to join your server... Please wait (3s)")
            setTimeout(() => joinBot(host, port, interaction.user), 3000)
        }).catch(() => dm.send("⌛ Time expired, please try again."))
    }

    // BUTTONS
    if (interaction.isButton()) {
        const id = interaction.customId

        if (id.startsWith("stop_")) {
            const userId = id.split("_")[1]
            if (activeBots[userId]) { activeBots[userId].quit(); delete activeBots[userId] }
            return interaction.reply({ content: "🛑 Bot stopped.", ephemeral: true })
        }

        if (id.startsWith("add_")) {
            const parts = id.split("_")
            const userId = parts[1], host = parts[2], port = parts[3]
            joinBot(host, port, interaction.user)
            return interaction.reply({ content: "➕ Extra bot joined.", ephemeral: true })
        }

        if (id.startsWith("kill_")) {
            const host = id.split("_")[1]
            killedIPs[host] = true
            saveKilled()
            return interaction.update({
                content: `💀 IP ${host} is now KILLED.`,
                components: [
                    new ActionRowBuilder().addComponents(
                        new ButtonBuilder().setCustomId(`revive_${host}`).setLabel("REVIVE").setStyle(ButtonStyle.Success)
                    )
                ]
            })
        }

        if (id.startsWith("revive_")) {
            const host = id.split("_")[1]
            delete killedIPs[host]
            saveKilled()
            return interaction.update({ content: `♻️ IP ${host} revived.`, components: [] })
        }
    }
})

// BOT JOIN FUNCTION WITH RETRY, KICK/BAN DM
function joinBot(host, port, user) {
    if (killedIPs[host]) { user.send("❌ This IP is killed."); return }
    const randomBotName = generateRandomName()
    let movementInterval, hasAuthenticated = false
    const bot = mineflayer.createBot({
        host, port: port ? parseInt(port) : 25565,
        username: randomBotName,
        auth: "offline",
        version: false
    })
    activeBots[user.id] = bot

    function startMovement() {
        if (movementInterval) clearInterval(movementInterval)
        movementInterval = setInterval(() => {
            if (!bot.entity) return
            const movements = ['forward','back','left','right']
            const move = movements[Math.floor(Math.random()*movements.length)]
            bot.setControlState(move,true)
            setTimeout(()=>bot.setControlState(move,false),500)
            if(Math.random()<0.5){ bot.setControlState('jump',true); setTimeout(()=>bot.setControlState('jump',false),500) }
            bot.look(bot.entity.yaw + 0.05, bot.entity.pitch, true)
        }, 5000)
    }

    bot.on('spawn', () => {
        if (!hasAuthenticated) {
            hasAuthenticated = true
            user.send(`✅ Bot successfully joined the server as ${randomBotName} 🎮`)
            let count = 0
            const authInterval = setInterval(() => {
                if (count < 3) { bot.chat("/register faizul"); bot.chat("/login faizul"); count++ }
                else clearInterval(authInterval)
            }, 2000)
        }
        startMovement()
    })

    bot.on('kick', (reason) => {
        user.send(`❌ Bot was kicked from server ${host}. Please resend IP to retry.`)
        delete activeBots[user.id]
    })
    bot.on('end', () => {
        user.send(`⚠️ Bot disconnected from server ${host}. Please resend IP to retry.`)
        delete activeBots[user.id]
    })
    bot.on('error', (err) => {
        user.send(`❌ Bot could not join ${host}:${port}. Error: ${err.message}\nPlease resend IP to retry.`)
        delete activeBots[user.id]
    })
    bot.on('death', () => { setTimeout(()=>{ try { bot._client.write('client_command', { actionId: 0 }) } catch(e){} startMovement() },2000) })
    bot.on('chat', (username, message) => {
        const consoleChannel = client.channels.cache.get(CONSOLE_CHANNEL_ID)
        if (consoleChannel) consoleChannel.send(`💬 [${host}] ${username}: ${message}`)
    })
}

client.login(DISCORD_TOKEN)
